from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)


class AIServiceError(Exception):
    """Raised when the AI provider is unconfigured or fails."""


def _strip_reasoning_only(content: str) -> str:
    """Removes <think>...</think> reasoning blocks while preserving inner code fences & full Markdown."""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", content, flags=re.IGNORECASE).strip()
    # Only unwrap an OUTER ```markdown ... ``` wrapper if the ENTIRE document starts & ends with it
    outer = re.match(r"^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$", cleaned, flags=re.IGNORECASE)
    if outer:
        return outer.group(1).strip()
    return cleaned


def _strip_reasoning_and_fences(content: str) -> str:
    """JSON helper: strips <think> blocks and extracts the first fenced block (for JSON outputs ONLY)."""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", content, flags=re.IGNORECASE).strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned, flags=re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    return cleaned


def _repair_json_outside_strings(text: str) -> str:
    """Repairs common LLM JSON slips ONLY outside double-quoted string literals:
    - Python booleans/None (True/False/None -> true/false/null)
    - Trailing commas before } or ]
    """
    out: list[str] = []
    in_str = False
    escape = False
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if in_str:
            out.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
            continue
        # Match bare Python literals outside strings
        matched = False
        for py_lit, json_lit in (("True", "true"), ("False", "false"), ("None", "null")):
            end = i + len(py_lit)
            if text[i:end] == py_lit:
                prev_ok = i == 0 or not (text[i - 1].isalnum() or text[i - 1] == "_")
                next_ok = end == n or not (text[end].isalnum() or text[end] == "_")
                if prev_ok and next_ok:
                    out.append(json_lit)
                    i = end
                    matched = True
                    break
        if matched:
            continue
        out.append(ch)
        i += 1
    repaired = "".join(out)
    # Remove trailing commas before } or ] (safe outside typical code bodies)
    repaired = re.sub(r",\s*([}\]])", r"\1", repaired)
    return repaired


def _parse_json_object_lenient(raw: str) -> dict[str, Any]:
    cleaned = _strip_reasoning_and_fences(raw)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end <= start:
        raise AIServiceError("AI did not return a valid JSON object for the coding problem.")
    snippet = cleaned[start : end + 1]
    try:
        parsed = json.loads(snippet, strict=False)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    repaired = _repair_json_outside_strings(snippet)
    try:
        parsed = json.loads(repaired, strict=False)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError as exc:
        raise AIServiceError(f"AI returned invalid JSON: {exc}") from exc
    raise AIServiceError("AI response JSON was not an object.")


def _extract_json_array(content: str) -> list[dict[str, Any]]:
    cleaned = _strip_reasoning_and_fences(content)
    for candidate in (cleaned, _repair_json_outside_strings(cleaned)):
        try:
            parsed = json.loads(candidate, strict=False)
            if isinstance(parsed, list):
                return parsed
            if isinstance(parsed, dict):
                for key in ("questions", "mcqs", "items", "data"):
                    if isinstance(parsed.get(key), list):
                        return parsed[key]
        except json.JSONDecodeError:
            pass

    # Fallback: locate outermost JSON array brackets
    start = cleaned.find("[")
    end = cleaned.rfind("]")
    if start != -1 and end > start:
        snippet = cleaned[start : end + 1]
        for candidate in (snippet, _repair_json_outside_strings(snippet)):
            try:
                parsed = json.loads(candidate, strict=False)
                if isinstance(parsed, list):
                    return parsed
            except json.JSONDecodeError:
                pass
        raise AIServiceError("AI returned invalid JSON list of questions.")

    raise AIServiceError("AI response did not contain a valid JSON list of questions")


def _normalize_question_item(item: dict[str, Any], default_topic: str, default_difficulty: str) -> dict[str, str] | None:
    prompt = str(item.get("prompt") or item.get("question") or "").strip()
    if not prompt:
        return None

    options = item.get("options")
    if isinstance(options, dict):
        opt_a = str(options.get("A") or options.get("a") or "").strip()
        opt_b = str(options.get("B") or options.get("b") or "").strip()
        opt_c = str(options.get("C") or options.get("c") or "").strip()
        opt_d = str(options.get("D") or options.get("d") or "").strip()
    elif isinstance(options, list) and len(options) >= 4:
        opt_a, opt_b, opt_c, opt_d = [str(x).strip() for x in options[:4]]
    else:
        opt_a = str(item.get("option_a") or "").strip()
        opt_b = str(item.get("option_b") or "").strip()
        opt_c = str(item.get("option_c") or "").strip()
        opt_d = str(item.get("option_d") or "").strip()

    if not all([opt_a, opt_b, opt_c, opt_d]):
        return None

    correct = str(item.get("correct_option") or item.get("answer") or "").strip().upper()
    if correct and len(correct) > 1:
        correct = correct[0]
    if correct not in {"A", "B", "C", "D"}:
        return None

    difficulty = str(item.get("difficulty") or default_difficulty).strip().lower()
    if difficulty not in {"easy", "medium", "hard"}:
        difficulty = default_difficulty

    topic = str(item.get("topic") or default_topic).strip()[:120] or default_topic
    explanation = str(item.get("explanation") or "").strip()

    return {
        "topic": topic,
        "difficulty": difficulty,
        "prompt": prompt,
        "option_a": opt_a,
        "option_b": opt_b,
        "option_c": opt_c,
        "option_d": opt_d,
        "correct_option": correct,
        "explanation": explanation,
    }


def _call_nvidia_chat(messages: list[dict[str, str]], temperature: float = 0.4, max_tokens: int = 2400) -> str:
    settings = get_settings()
    if not settings.ai_configured:
        raise AIServiceError(
            "AI service is not configured. Set NVIDIA_API_KEY in the backend environment variables."
        )

    url = f"{settings.nvidia_base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.nvidia_api_key.strip()}",
        "Content-Type": "application/json",
    }
    payload: dict[str, Any] = {
        "model": settings.nvidia_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    # Disable verbose reasoning tokens on Nemotron models so responses stay fast (5-8s) and fit JSON cleanly
    if "nemotron" in settings.nvidia_model.lower():
        payload["chat_template_kwargs"] = {"enable_thinking": False}

    try:
        with httpx.Client(timeout=settings.nvidia_timeout_seconds) as client:
            response = client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        raise AIServiceError("AI request timed out. Please try again.") from exc
    except httpx.HTTPError as exc:
        raise AIServiceError(f"Failed to contact NVIDIA AI API: {exc}") from exc

    if response.status_code >= 400:
        detail = response.text[:300]
        logger.warning("NVIDIA API error %s: %s", response.status_code, detail)
        raise AIServiceError(f"NVIDIA AI API returned HTTP {response.status_code}: {detail}")

    data = response.json()
    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise AIServiceError("Unexpected response format from NVIDIA AI API") from exc

    if not content:
        raise AIServiceError("NVIDIA AI API returned an empty response")
    return content


def generate_mcqs(
    *,
    course_title: str,
    topic: str,
    difficulty: str,
    count: int = 5,
    material_text: str | None = None,
) -> list[dict[str, str]]:
    source_section = ""
    if material_text and material_text.strip():
        excerpt = material_text.strip()[:7000]
        source_section = (
            f"\n\nBase the questions strictly on this uploaded learning material:\n\"\"\"\n{excerpt}\n\"\"\""
        )

    system_prompt = (
        "You are an expert university educator creating rigorous multiple-choice questions (MCQs). "
        "Respond ONLY with a valid JSON array of objects, with no extra commentary or markdown. "
        "Each object must contain exact keys: "
        '"prompt", "option_a", "option_b", "option_c", "option_d", "correct_option" (one of "A","B","C","D"), '
        '"explanation", "topic", "difficulty". '
        "Ensure exactly one option is unambiguously correct and distractors are plausible."
    )
    user_prompt = (
        f"Course: {course_title}\n"
        f"Topic: {topic}\n"
        f"Difficulty: {difficulty}\n"
        f"Generate exactly {count} distinct MCQs."
        f"{source_section}"
    )

    raw = _call_nvidia_chat(
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        temperature=0.4,
        max_tokens=2800,
    )
    items = _extract_json_array(raw)
    normalized: list[dict[str, str]] = []
    for item in items:
        if isinstance(item, dict):
            q = _normalize_question_item(item, topic, difficulty)
            if q:
                normalized.append(q)

    if not normalized:
        raise AIServiceError("AI generated no valid MCQs matching the required schema.")
    return normalized[:count]


def generate_explanation(
    *,
    prompt: str,
    options: dict[str, str],
    correct_option: str,
    topic: str,
) -> str:
    options_text = "\n".join(f"{k}: {v}" for k, v in options.items())
    system_prompt = (
        "You are a clear, concise academic tutor. Write a helpful 2-3 sentence explanation "
        "explaining why the correct option is right and briefly clarifying any common misconception. "
        "Output only the explanation text."
    )
    user_prompt = (
        f"Topic: {topic}\n"
        f"Question: {prompt}\n"
        f"Options:\n{options_text}\n"
        f"Correct Answer: {correct_option}"
    )
    raw = _call_nvidia_chat(
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        temperature=0.3,
        max_tokens=400,
    )
    return _strip_reasoning_and_fences(raw).strip()


def generate_recommendation_text(
    *,
    course_title: str,
    topic: str,
    score_percentage: float,
    material_title: str | None = None,
) -> tuple[str, bool]:
    """Tries to produce a concise personalized study recommendation via NVIDIA AI.
    Falls back cleanly to a deterministic material-linked recommendation if AI is unconfigured/unavailable.
    """
    material_hint = (
        f' Review the course material "{material_title}" focusing on core concepts and worked examples.'
        if material_title
        else " Review your lecture notes and practice foundational problems on this topic."
    )
    fallback = (
        f"Your score in {topic} ({score_percentage:.0f}%) is below the 50% mastery threshold.{material_hint} "
        f"Focus on explaining key definitions in your own words before re-attempting related practice questions."
    )

    settings = get_settings()
    if not settings.ai_configured:
        return fallback, False

    try:
        system_prompt = (
            "You are an encouraging academic advisor. Write a concise, actionable 2-sentence study recommendation "
            "for a student who scored below 50% on a topic. Output only plain text."
        )
        user_prompt = (
            f"Course: {course_title}\n"
            f"Weak Topic: {topic}\n"
            f"Score: {score_percentage:.1f}%\n"
            f"Recommended Course Material: {material_title or 'General course notes'}"
        )
        raw = _call_nvidia_chat(
            [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.4,
            max_tokens=220,
        )
        text = _strip_reasoning_and_fences(raw).strip()
        if text:
            return text, True
    except AIServiceError as exc:
        logger.info("AI recommendation enrichment skipped: %s", exc)

    return fallback, False


def generate_coding_problem(
    *,
    course_title: str,
    topic: str,
    difficulty: str,
) -> dict[str, Any]:
    """Generates a complete Python coding challenge with worked examples, starter code,
    a working reference solution, visible test cases, and hidden grading test cases.
    """
    system_prompt = (
        "You are an expert computer science professor designing algorithmic Python coding problems. "
        "Respond ONLY with a single valid JSON object (no markdown, no extra text). "
        "The function must be pure (no input(), no print(), no external libraries outside Python stdlib like math/collections/heapq) "
        "and return a JSON-serializable value (int, float, bool, str, list, dict). "
        "Required exact JSON keys:\n"
        '- "title": short crisp title\n'
        '- "description": clear problem statement explaining inputs and return value\n'
        '- "constraints": short plain-text bullet constraints\n'
        '- "function_name": valid snake_case Python function name (e.g. "two_sum")\n'
        '- "starter_code": Python function signature with docstring and `pass`\n'
        '- "reference_solution": complete, correct Python implementation defining the exact same function_name\n'
        '- "examples": array of 2 objects, each with "input", "output", "explanation" (human-readable strings)\n'
        '- "test_cases": array of 6 objects (first 2 with "is_hidden": false, last 4 with "is_hidden": true). '
        'Each test case has "args" (JSON array of positional arguments passed to function(*args)), '
        '"expected" (exact JSON return value), and "is_hidden" (boolean).\n'
        "CRITICAL JSON RULES: Output strictly valid RFC-8259 JSON. Use lowercase true, false, null "
        "(NEVER Python True, False, None). Escape newlines inside code strings as \\n and double-quotes as \\\". "
        "Do NOT leave trailing commas.\n"
        "Double-check every single test case's expected output mentally so it matches reference_solution 100%."
    )
    user_prompt = (
        f"Course: {course_title}\n"
        f"Topic: {topic}\n"
        f"Difficulty: {difficulty}\n"
        "Create one crisp, self-contained Python coding problem with 2 visible and 4 hidden test cases."
    )

    obj: dict[str, Any] | None = None
    last_err: Exception | None = None
    for attempt in range(2):
        msgs = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        if attempt == 1:
            msgs.append(
                {
                    "role": "user",
                    "content": (
                        "Your previous output had invalid JSON syntax. Return ONLY a strictly valid JSON object "
                        "with lowercase true/false/null, no trailing commas, and properly escaped strings."
                    ),
                }
            )
        raw = _call_nvidia_chat(
            msgs,
            temperature=0.35 if attempt == 0 else 0.1,
            max_tokens=2600,
        )
        try:
            obj = _parse_json_object_lenient(raw)
            break
        except AIServiceError as exc:
            last_err = exc
            logger.warning("Coding problem JSON parse attempt %d failed: %s", attempt + 1, exc)

    if obj is None:
        raise last_err or AIServiceError("AI returned invalid JSON for coding problem.")

    required = ("title", "description", "function_name", "starter_code", "reference_solution", "test_cases")
    for key in required:
        if not obj.get(key):
            raise AIServiceError(f"AI coding problem missing required field '{key}'.")

    normalized_cases = []
    for idx, tc in enumerate(obj["test_cases"], start=1):
        if not isinstance(tc, dict) or "args" not in tc or "expected" not in tc:
            continue
        args = tc["args"] if isinstance(tc["args"], list) else [tc["args"]]
        normalized_cases.append(
            {
                "input_json": json.dumps(args),
                "expected_json": json.dumps(tc["expected"]),
                "is_hidden": bool(tc.get("is_hidden", idx > 2)),
                "position": idx,
            }
        )
    if not normalized_cases:
        raise AIServiceError("AI generated no valid test cases.")

    examples = []
    for ex in obj.get("examples", []) or []:
        if isinstance(ex, dict):
            examples.append(
                {
                    "input": str(ex.get("input", "")),
                    "output": str(ex.get("output", "")),
                    "explanation": str(ex.get("explanation", "")),
                }
            )

    return {
        "title": str(obj["title"]).strip()[:200],
        "topic": topic.strip()[:120],
        "difficulty": difficulty,
        "description": str(obj["description"]).strip(),
        "constraints": str(obj.get("constraints", "")).strip(),
        "function_name": str(obj["function_name"]).strip()[:80],
        "starter_code": str(obj["starter_code"]).strip(),
        "reference_solution": str(obj["reference_solution"]).strip(),
        "examples": examples,
        "test_cases": normalized_cases,
    }


def generate_study_notes(
    *,
    course_title: str,
    topic: str,
    title: str,
    instructions: str,
    level: str = "undergraduate",
    existing_draft: str | None = None,
    refine_instruction: str | None = None,
) -> str:
    """Generates or refines rich, textbook-quality structured Markdown study notes for a teacher."""
    system_prompt = (
        "You are an acclaimed university professor writing crisp, visually organized, exam-ready study handouts "
        "in clean Markdown. Avoid walls of text—make every section scannable, insightful, and practical.\n\n"
        "Structure the notes with these exact Markdown sections (adapt to the topic):\n"
        "## Learning Objectives\n"
        "3–4 concise bullet points stating what the student will be able to do.\n\n"
        "## Core Concept & Intuition\n"
        "Explain the concept in clear plain English using a relatable real-world analogy and short paragraphs.\n\n"
        "## Key Definitions & Comparison\n"
        "Use a clean Markdown table comparing key terms, approaches, properties, or complexities where relevant.\n\n"
        "## Detailed Breakdown / Formulas / Code\n"
        "Present step-by-step rules, formulas, or clean well-commented code inside fenced code blocks (e.g. ```python).\n\n"
        "## Visual Diagram\n"
        "Include a clean, compact ASCII diagram inside a fenced ```text code block to illustrate the concept visually (e.g., graph nodes/edges, tree, flow, or timeline).\n\n"
        "## Worked Example\n"
        "Walk through at least one concrete example step-by-step showing inputs, reasoning, and final answer.\n\n"
        "> **Exam Tip & Common Pitfall:** Highlight the #1 mistake students make and how to avoid it.\n\n"
        "## Quick Self-Check\n"
        "Write 3 short practice questions followed by concise 1-line answers.\n\n"
        "## Key Takeaways\n"
        "4–5 crisp bullet points for rapid revision.\n\n"
        "## Recommended Videos & Reading Links\n"
        "Provide 3–4 helpful Markdown links: use safe YouTube search URLs (`https://www.youtube.com/results?search_query=<url-encoded-topic>`) and reputable reading/documentation links (e.g., GeeksforGeeks, Wikipedia, Python Docs, MDN, or Khan Academy search URLs). Do NOT invent specific YouTube video IDs.\n\n"
        "Output ONLY the clean Markdown study notes — no preamble or meta-commentary."
    )

    if existing_draft and refine_instruction:
        user_prompt = (
            f"Course: {course_title}\n"
            f"Topic / Chapter: {topic}\n"
            f"Notes Title: {title}\n\n"
            f"Existing draft:\n\"\"\"\n{existing_draft[:10000]}\n\"\"\"\n\n"
            f"Teacher's requested update:\n{refine_instruction.strip()}\n\n"
            "Return the complete updated, richly formatted Markdown study notes."
        )
    else:
        user_prompt = (
            f"Course: {course_title}\n"
            f"Topic / Chapter: {topic}\n"
            f"Notes Title: {title}\n"
            f"Audience Level: {level}\n\n"
            f"Teacher's instructions for what to include:\n{instructions.strip()}"
        )

    raw = _call_nvidia_chat(
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        temperature=0.45,
        max_tokens=3500,
    )
    cleaned = _strip_reasoning_only(raw).strip()
    if not cleaned:
        raise AIServiceError("AI returned empty study notes. Please try again.")
    return cleaned


def chat_study_assistant(
    *,
    student_name: str,
    messages: list[dict[str, str]],
    course_context: str = "",
    weak_topics: list[str] | None = None,
) -> str:
    """Course-grounded AI study tutor for students (disabled during active timed assessments)."""
    context_blocks = []
    if course_context.strip():
        context_blocks.append(f"Relevant course notes/materials:\n\"\"\"\n{course_context.strip()[:7000]}\n\"\"\"")
    if weak_topics:
        context_blocks.append(
            "Topics where this student recently scored below 50% (be extra encouraging and clear here): "
            + ", ".join(weak_topics[:8])
        )
    extra_ctx = ("\n\n" + "\n\n".join(context_blocks)) if context_blocks else ""

    system_prompt = (
        f"You are LearnLens's friendly, clear AI Study Assistant helping student {student_name}. "
        "Explain concepts step-by-step using simple language, concrete examples, and short bullet points. "
        "Prioritize the provided course notes when answering, and clearly say when adding general knowledge. "
        "Keep tables compact and always finish every section, code block, and table completely without cutting off. "
        "Do NOT pretend to grade official tests or reveal hidden exam answer keys."
        f"{extra_ctx}"
    )

    chat_msgs = [{"role": "system", "content": system_prompt}]
    # Keep last 14 turns to preserve rich follow-up context
    for m in messages[-14:]:
        role = m.get("role")
        content = (m.get("content") or "").strip()
        if role in {"user", "assistant"} and content:
            chat_msgs.append({"role": role, "content": content[:4500]})

    raw = _call_nvidia_chat(chat_msgs, temperature=0.5, max_tokens=3200)
    cleaned = _strip_reasoning_only(raw).strip()
    if not cleaned:
        raise AIServiceError("AI Study Assistant returned an empty reply. Please try again.")
    return cleaned

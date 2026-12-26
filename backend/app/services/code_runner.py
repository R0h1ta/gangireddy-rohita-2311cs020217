from __future__ import annotations

import ast
import json
import subprocess
import sys
import tempfile
import textwrap
import time
from pathlib import Path
from typing import Any

ALLOWED_IMPORTS = {
    "math",
    "collections",
    "itertools",
    "heapq",
    "bisect",
    "functools",
    "re",
    "json",
    "string",
    "typing",
    "decimal",
    "fractions",
    "statistics",
    "copy",
    "operator",
    "enum",
    "dataclasses",
}

BLOCKED_CALLS = {
    "open",
    "eval",
    "exec",
    "compile",
    "__import__",
    "input",
    "globals",
    "locals",
    "vars",
    "dir",
    "getattr",
    "setattr",
    "delattr",
    "breakpoint",
    "exit",
    "quit",
    "help",
}

BLOCKED_ATTR_PREFIX = "__"
MAX_CODE_CHARS = 20_000
TIMEOUT_SECONDS = 3.0


class CodeSafetyError(Exception):
    """Raised when submitted code fails AST security validation."""


def validate_python_code(source_code: str) -> None:
    if not source_code or not source_code.strip():
        raise CodeSafetyError("Code cannot be empty.")
    if len(source_code) > MAX_CODE_CHARS:
        raise CodeSafetyError(f"Code exceeds maximum allowed length of {MAX_CODE_CHARS} characters.")

    try:
        tree = ast.parse(source_code)
    except SyntaxError as exc:
        raise CodeSafetyError(f"Syntax error on line {exc.lineno}: {exc.msg}") from exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_IMPORTS:
                    raise CodeSafetyError(
                        f"Import '{alias.name}' is not allowed in the sandbox. "
                        f"Allowed modules: {', '.join(sorted(ALLOWED_IMPORTS))}"
                    )
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root not in ALLOWED_IMPORTS:
                raise CodeSafetyError(
                    f"Import from '{node.module}' is not allowed in the sandbox. "
                    f"Allowed modules: {', '.join(sorted(ALLOWED_IMPORTS))}"
                )
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALLS:
                raise CodeSafetyError(f"Call to '{node.func.id}()' is blocked for security.")
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith(BLOCKED_ATTR_PREFIX) and node.attr.endswith(BLOCKED_ATTR_PREFIX):
                raise CodeSafetyError(f"Access to dunder attribute '{node.attr}' is blocked.")
        elif isinstance(node, ast.Name):
            if node.id.startswith("__") and node.id.endswith("__"):
                if node.id != "__init__":
                    raise CodeSafetyError(f"Access to '{node.id}' is blocked.")


_HARNESS_TEMPLATE = textwrap.dedent(
    """
    import json
    import sys
    import io
    import contextlib
    import traceback

    DATA_PATH = sys.argv[1]
    CODE_PATH = sys.argv[2]
    FUNC_NAME = sys.argv[3]

    with open(DATA_PATH, "r", encoding="utf-8") as f:
        test_cases = json.load(f)

    with open(CODE_PATH, "r", encoding="utf-8") as f:
        user_code = f.read()

    ns = {}
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(compile(user_code, "<submission>", "exec"), ns)
    except Exception as exc:
        print(json.dumps({"fatal_error": f"{type(exc).__name__}: {exc}", "results": []}))
        sys.exit(0)

    fn = ns.get(FUNC_NAME)
    if not callable(fn):
        print(json.dumps({
            "fatal_error": f"Function '{FUNC_NAME}' not found. Keep the starter function signature unchanged.",
            "results": [],
        }))
        sys.exit(0)

    def values_equal(actual, expected):
        if type(actual) is bool or type(expected) is bool:
            return actual is expected
        if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
            return abs(float(actual) - float(expected)) < 1e-6
        if isinstance(actual, list) and isinstance(expected, list):
            return len(actual) == len(expected) and all(values_equal(a, b) for a, b in zip(actual, expected))
        if isinstance(actual, tuple) and isinstance(expected, list):
            return len(actual) == len(expected) and all(values_equal(a, b) for a, b in zip(actual, expected))
        if isinstance(actual, dict) and isinstance(expected, dict):
            return set(actual.keys()) == set(expected.keys()) and all(values_equal(actual[k], expected[k]) for k in actual)
        return actual == expected

    results = []
    for tc in test_cases:
        buf = io.StringIO()
        try:
            args = json.loads(tc["input_json"])
            expected = json.loads(tc["expected_json"])
            if not isinstance(args, list):
                args = [args]
            with contextlib.redirect_stdout(buf):
                actual = fn(*args)
            if isinstance(actual, tuple):
                actual_serial = list(actual)
            else:
                actual_serial = actual
            passed = values_equal(actual, expected)
            results.append({
                "id": tc["id"],
                "passed": bool(passed),
                "actual": json.dumps(actual_serial)[:600],
                "expected": json.dumps(expected)[:600],
                "input": json.dumps(args)[:600],
                "stdout": buf.getvalue()[:400],
                "error": None,
            })
        except Exception as exc:
            results.append({
                "id": tc["id"],
                "passed": False,
                "actual": None,
                "expected": tc["expected_json"][:600],
                "input": tc["input_json"][:600],
                "stdout": buf.getvalue()[:400],
                "error": f"{type(exc).__name__}: {exc}"[:400],
            })

    print(json.dumps({"fatal_error": None, "results": results}))
    """
)


def execute_python_tests(
    *,
    source_code: str,
    function_name: str,
    test_cases: list[dict[str, Any]],
    mask_hidden: bool = True,
) -> dict[str, Any]:
    """Runs Python code against structured JSON test cases in an isolated subprocess.
    Each item in test_cases needs: {id, input_json, expected_json, is_hidden, position}.
    """
    t0 = time.time()
    try:
        validate_python_code(source_code)
    except CodeSafetyError as exc:
        return {
            "status": "blocked",
            "passed_count": 0,
            "total_count": len(test_cases),
            "score_pct": 0.0,
            "execution_ms": int((time.time() - t0) * 1000),
            "error_message": str(exc),
            "results": [],
        }

    if not test_cases:
        return {
            "status": "runtime_error",
            "passed_count": 0,
            "total_count": 0,
            "score_pct": 0.0,
            "execution_ms": 0,
            "error_message": "No test cases configured for this problem.",
            "results": [],
        }

    with tempfile.TemporaryDirectory(prefix="aistudylab_run_") as tmpdir:
        tmp = Path(tmpdir)
        harness_path = tmp / "_harness.py"
        data_path = tmp / "_cases.json"
        code_path = tmp / "_code.py"

        harness_path.write_text(_HARNESS_TEMPLATE, encoding="utf-8")
        data_path.write_text(json.dumps(test_cases), encoding="utf-8")
        code_path.write_text(source_code, encoding="utf-8")

        try:
            proc = subprocess.run(
                [sys.executable, "-I", str(harness_path), str(data_path), str(code_path), function_name],
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=TIMEOUT_SECONDS,
            )
        except subprocess.TimeoutExpired:
            return {
                "status": "timeout",
                "passed_count": 0,
                "total_count": len(test_cases),
                "score_pct": 0.0,
                "execution_ms": int(TIMEOUT_SECONDS * 1000),
                "error_message": f"Execution timed out after {TIMEOUT_SECONDS:.0f}s. Check for infinite loops.",
                "results": [],
            }

        exec_ms = int((time.time() - t0) * 1000)

        if proc.returncode != 0 or not proc.stdout.strip():
            stderr = (proc.stderr or "Execution failed")[:500]
            return {
                "status": "runtime_error",
                "passed_count": 0,
                "total_count": len(test_cases),
                "score_pct": 0.0,
                "execution_ms": exec_ms,
                "error_message": stderr,
                "results": [],
            }

        try:
            payload = json.loads(proc.stdout.strip().splitlines()[-1])
        except json.JSONDecodeError:
            return {
                "status": "runtime_error",
                "passed_count": 0,
                "total_count": len(test_cases),
                "score_pct": 0.0,
                "execution_ms": exec_ms,
                "error_message": "Unexpected runner output.",
                "results": [],
            }

        if payload.get("fatal_error"):
            return {
                "status": "runtime_error",
                "passed_count": 0,
                "total_count": len(test_cases),
                "score_pct": 0.0,
                "execution_ms": exec_ms,
                "error_message": payload["fatal_error"],
                "results": [],
            }

        raw_map = {r["id"]: r for r in payload.get("results", [])}
        formatted: list[dict[str, Any]] = []
        passed_count = 0
        has_runtime_err = False

        for tc in test_cases:
            res = raw_map.get(tc["id"], {"passed": False, "error": "Missing result"})
            ok = bool(res.get("passed"))
            if ok:
                passed_count += 1
            if res.get("error"):
                has_runtime_err = True

            is_hidden = bool(tc.get("is_hidden", False))
            if is_hidden and mask_hidden:
                formatted.append(
                    {
                        "test_case_id": tc["id"],
                        "position": tc["position"],
                        "is_hidden": True,
                        "passed": ok,
                        "input": None,
                        "expected": None,
                        "actual": None,
                        "stdout": None,
                        "error": "Runtime error on hidden test" if res.get("error") else None,
                    }
                )
            else:
                formatted.append(
                    {
                        "test_case_id": tc["id"],
                        "position": tc["position"],
                        "is_hidden": is_hidden,
                        "passed": ok,
                        "input": res.get("input"),
                        "expected": res.get("expected"),
                        "actual": res.get("actual"),
                        "stdout": res.get("stdout") or "",
                        "error": res.get("error"),
                    }
                )

        total = len(test_cases)
        score_pct = round((passed_count / total) * 100.0, 1) if total > 0 else 0.0
        if passed_count == total:
            status = "accepted"
        elif has_runtime_err and passed_count == 0:
            status = "runtime_error"
        elif passed_count > 0:
            status = "partial"
        else:
            status = "wrong_answer"

        return {
            "status": status,
            "passed_count": passed_count,
            "total_count": total,
            "score_pct": score_pct,
            "execution_ms": exec_ms,
            "error_message": None,
            "results": formatted,
        }


def validate_python_scratchpad(source_code: str) -> None:
    """Same AST security rules as test runner, EXCEPT `input()` is allowed via redirected stdin."""
    if not source_code or not source_code.strip():
        raise CodeSafetyError("Code cannot be empty.")
    if len(source_code) > MAX_CODE_CHARS:
        raise CodeSafetyError(f"Code exceeds maximum allowed length of {MAX_CODE_CHARS} characters.")
    try:
        tree = ast.parse(source_code)
    except SyntaxError as exc:
        raise CodeSafetyError(f"Syntax error on line {exc.lineno}: {exc.msg}") from exc

    scratch_blocked = BLOCKED_CALLS - {"input"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_IMPORTS:
                    raise CodeSafetyError(
                        f"Import '{alias.name}' is not allowed. Allowed modules: {', '.join(sorted(ALLOWED_IMPORTS))}"
                    )
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root not in ALLOWED_IMPORTS:
                raise CodeSafetyError(
                    f"Import from '{node.module}' is not allowed. Allowed modules: {', '.join(sorted(ALLOWED_IMPORTS))}"
                )
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in scratch_blocked:
                raise CodeSafetyError(f"Call to '{node.func.id}()' is blocked for security.")
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith(BLOCKED_ATTR_PREFIX) and node.attr.endswith(BLOCKED_ATTR_PREFIX):
                raise CodeSafetyError(f"Access to dunder attribute '{node.attr}' is blocked.")
        elif isinstance(node, ast.Name):
            if node.id.startswith("__") and node.id.endswith("__") and node.id not in {"__init__", "__name__", "__main__"}:
                raise CodeSafetyError(f"Access to '{node.id}' is blocked.")


def execute_python_scratchpad(*, source_code: str, stdin_text: str = "") -> dict[str, Any]:
    """Runs standalone Python scratchpad code with custom stdin in an isolated subprocess."""
    t0 = time.time()
    try:
        validate_python_scratchpad(source_code)
    except CodeSafetyError as exc:
        return {
            "status": "blocked",
            "stdout": "",
            "stderr": str(exc),
            "execution_ms": int((time.time() - t0) * 1000),
        }

    with tempfile.TemporaryDirectory(prefix="aistudylab_ide_") as tmpdir:
        code_path = Path(tmpdir) / "main.py"
        code_path.write_text(source_code, encoding="utf-8")
        try:
            proc = subprocess.run(
                [sys.executable, "-I", str(code_path)],
                cwd=tmpdir,
                input=stdin_text,
                capture_output=True,
                text=True,
                timeout=TIMEOUT_SECONDS,
            )
            exec_ms = int((time.time() - t0) * 1000)
            stdout = (proc.stdout or "")[:16000]
            stderr = (proc.stderr or "")[:8000]
            return {
                "status": "ok" if proc.returncode == 0 else "runtime_error",
                "stdout": stdout,
                "stderr": stderr,
                "execution_ms": exec_ms,
            }
        except subprocess.TimeoutExpired:
            return {
                "status": "timeout",
                "stdout": "",
                "stderr": f"Execution timed out after {TIMEOUT_SECONDS:.0f}s. Check for infinite loops.",
                "execution_ms": int(TIMEOUT_SECONDS * 1000),
            }

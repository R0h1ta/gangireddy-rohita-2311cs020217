from __future__ import annotations

import io
import re
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.config import get_settings

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}


def _clean_text(raw: str) -> str:
    text = raw.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_text_from_bytes(filename: str, data: bytes) -> tuple[str, str]:
    """Extract plain text from supported document bytes. Returns (file_type, extracted_text)."""
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed types: PDF, DOCX, TXT, MD.",
        )

    if ext in {".txt", ".md"}:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = data.decode("latin-1", errors="ignore")
        return ext.lstrip("."), _clean_text(text)

    if ext == ".pdf":
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data))
            pages = [page.extract_text() or "" for page in reader.pages]
            return "pdf", _clean_text("\n\n".join(pages))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Failed to read PDF file: {exc}",
            )

    if ext == ".docx":
        try:
            from docx import Document

            doc = Document(io.BytesIO(data))
            paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
            return "docx", _clean_text("\n".join(paragraphs))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Failed to read DOCX file: {exc}",
            )

    return ext.lstrip("."), ""


async def save_and_extract_material(upload: UploadFile) -> tuple[str, str, str, str]:
    """Validates size/type, stores file safely, extracts text.
    Returns (safe_original_name, file_type, storage_path, extracted_text).
    """
    settings = get_settings()
    if not upload.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Filename is required")

    original_name = Path(upload.filename).name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed types: PDF, DOCX, TXT, MD.",
        )

    max_bytes = settings.max_upload_mb * 1024 * 1024
    data = await upload.read()
    if len(data) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum size of {settings.max_upload_mb} MB",
        )

    file_type, extracted_text = extract_text_from_bytes(original_name, data)

    stored_name = f"{uuid.uuid4().hex}{ext}"
    dest = settings.upload_path / stored_name
    dest.write_bytes(data)

    return original_name, file_type, str(dest), extracted_text

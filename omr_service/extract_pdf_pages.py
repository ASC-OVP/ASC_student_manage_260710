from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium


def render_pdf_pages(file_path: str, output_dir: str, base_name: str, scale: float) -> dict[str, Any]:
    source = Path(file_path)
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)

    doc = pdfium.PdfDocument(str(source))
    page_count = len(doc)
    pages: list[dict[str, Any]] = []

    for index in range(page_count):
        page_number = index + 1
        image = doc[index].render(scale=scale).to_pil().convert("RGB")
        output_path = out / f"{base_name}-page-{page_number:03d}.png"
        image.save(output_path, "PNG", optimize=True)
        pages.append(
            {
                "path": str(output_path),
                "fileType": "image/png",
                "fileSize": output_path.stat().st_size,
                "pageNumber": page_number,
                "pageCount": page_count,
                "width": image.size[0],
                "height": image.size[1],
            }
        )

    return {"pageCount": page_count, "pages": pages}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--base-name", required=True)
    parser.add_argument("--scale", type=float, default=2.0)
    args = parser.parse_args()

    print(json.dumps(render_pdf_pages(args.file, args.output_dir, args.base_name, args.scale), ensure_ascii=False))


if __name__ == "__main__":
    main()

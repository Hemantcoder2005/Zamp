"""Bounded upload validation, used by Next.js before publishing a document."""
import json
import sys
import pymupdf as fitz
from PIL import Image


def inspect(path, mime, max_pages=40, max_pixels=25_000_000):
    if mime == 'application/pdf':
        with fitz.open(path) as pdf:
            if pdf.needs_pass or not 0 < len(pdf) <= max_pages:
                raise ValueError('PDF must be unencrypted and within the page limit')
            pages = []
            for page in pdf:
                if page.rect.width <= 0 or page.rect.height <= 0 or page.rect.width * page.rect.height > max_pixels:
                    raise ValueError('Page dimensions exceed the safe limit')
                if any(image['width'] * image['height'] > max_pixels for image in page.get_image_info()):
                    raise ValueError('Embedded image dimensions exceed the safe limit')
                pages.append({'width': page.rect.width, 'height': page.rect.height})
            return pages
    if mime not in ('image/png', 'image/jpeg'):
        raise ValueError('Use PDF, PNG, or JPEG')
    Image.MAX_IMAGE_PIXELS = max_pixels
    with Image.open(path) as img:
        if img.format not in ('PNG', 'JPEG') or img.width * img.height > max_pixels:
            raise ValueError('Image dimensions exceed the safe limit')
        img.verify()
        return [{'width': img.width, 'height': img.height}]


if __name__ == '__main__':
    try:
        print(json.dumps(inspect(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]))))
    except Exception:
        print('Invalid, encrypted, or oversized document', file=sys.stderr)
        sys.exit(1)

"""Entrypoint ASGI untuk Vercel Python Serverless Functions."""

import os
import sys

# Pastikan direktori root backend/ berada di sys.path sebelum mengimpor app.main
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app.main import app

__all__ = ["app"]

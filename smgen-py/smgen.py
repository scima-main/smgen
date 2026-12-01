#!/usr/bin/env python3
"""Launcher: `python smgen.py <command>` (or `pip install -e .` for the `smgen` entry point)."""
import sys
from smgen.cli import main
sys.exit(main())

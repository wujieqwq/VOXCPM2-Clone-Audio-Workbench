import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend.main import cli_entry

if __name__ == "__main__":
    cli_entry()

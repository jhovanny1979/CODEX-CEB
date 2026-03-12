from __future__ import annotations

import argparse
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class UTF8StaticHandler(SimpleHTTPRequestHandler):
    """Serve static files with explicit UTF-8 charset for text assets."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve frontend with UTF-8 headers.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=5500, help="Bind port (default: 5500)")
    args = parser.parse_args()

    web_root = os.path.dirname(os.path.abspath(__file__))
    os.chdir(web_root)

    server = ThreadingHTTPServer((args.host, args.port), UTF8StaticHandler)
    print(f"Serving UTF-8 frontend at http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

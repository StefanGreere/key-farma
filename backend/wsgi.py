# punctul de intrare pentru serverul de productie (gunicorn), folosit la deploy (T24)
import encodings.idna  # noqa: F401  (incarca codificarea idna inainte de firele lui gunicorn)

from app import create_app

app = create_app()
# punctul de intrare pentru serverul de productie (gunicorn), folosit la deploy
from app import create_app

app = create_app()
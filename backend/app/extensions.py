from flask_socketio import SocketIO
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
# threading: merge cu serverul de dezvoltare Flask (flask run) si cu simple-websocket
socketio = SocketIO(async_mode="threading")

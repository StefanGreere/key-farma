from flask import jsonify

def success(data=None, status_code=200):
    return jsonify({"status": "success", "data": data}), status_code

def error(message, status_code=400):
    return jsonify({"status": "error", "error": message}), status_code

def not_implemented(feature):
        return error(f"Neimplementat inca: {feature}", 501)
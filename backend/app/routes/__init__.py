from . import admin, auth, medications, pharmacies, reports

def register_blueprints(app):
    for module in (auth, pharmacies, medications, reports, admin):
        app.register_blueprint(module.bp)
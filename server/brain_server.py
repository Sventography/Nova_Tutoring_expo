from flask import Flask
from brain_teasers import bp as brain_bp
import os

app = Flask(__name__)
app.register_blueprint(brain_bp)

@app.get("/api/ping")
def ping():
    return "pong"

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5055)), debug=True)


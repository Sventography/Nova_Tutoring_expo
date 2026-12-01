from flask import Flask, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

@app.route("/ask", methods=["POST"])
def ask():
  return jsonify(error="Open Ask Nova in the app."), 410

if __name__ == "__main__":
  app.run(host="0.0.0.0", port=5055, debug=True)

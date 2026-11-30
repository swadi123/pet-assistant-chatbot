
import os
import re

from flask import Flask, render_template, request, redirect, url_for, jsonify
from flask_sqlalchemy import SQLAlchemy
from dotenv import load_dotenv
from groq import Groq

# Load environment variables
load_dotenv()

# Initialize Flask application
app = Flask(__name__)

# Configure SQLite database
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///pets.db"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)

# Initialize Groq
api_key = os.getenv("GROQ_API_KEY")
client = Groq(api_key=api_key) if api_key else None


# Pet database model
class Pet(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    species = db.Column(db.String(50), nullable=False)
    age = db.Column(db.Integer, nullable=False)
    breed = db.Column(db.String(100), nullable=False)


# Create database tables
with app.app_context():
    db.create_all()


# Home page and pet registration
@app.route("/", methods=["GET", "POST"])
def home():
    if request.method == "POST":
        try:
            name = request.form.get("name", "").strip()
            species = request.form.get("species", "").strip()
            breed = request.form.get("breed", "").strip()
            age_text = request.form.get("age", "").strip()

            if not name or not species or not breed or not age_text:
                return "Please fill in all pet details.", 400

            age = int(age_text)

            if age < 0 or age > 100:
                return "Please enter a valid pet age.", 400

            pet = Pet(
                name=name,
                species=species,
                age=age,
                breed=breed
            )

            db.session.add(pet)
            db.session.commit()

            return redirect(url_for("home"))

        except ValueError:
            return "Please enter a valid number for pet age.", 400

    pets = Pet.query.order_by(Pet.id.desc()).all()
    return render_template("index.html", pets=pets)


# Format AI responses for clean chatbot display
def clean_response(text):
    if not text:
        return "Sorry, I couldn't generate a response. Please try again."

    # Remove horizontal separators
    text = re.sub(r"(?m)^\s*[-*_]{3,}\s*$", "", text)

    # Remove Markdown heading markers but keep the heading text
    text = re.sub(r"(?m)^\s{0,3}#{1,6}\s+", "", text)

    # Remove bold and italic markers while keeping the text
    text = re.sub(r"\*\*(.*?)\*\*", r"\1", text)
    text = re.sub(r"__(.*?)__", r"\1", text)
    text = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"\1", text)
    text = re.sub(r"(?<!_)_([^_\n]+)_(?!_)", r"\1", text)

    # Remove Markdown table formatting if the model generates a table
    lines = []
    for line in text.splitlines():
        stripped = line.strip()

        if stripped.startswith("|") and stripped.endswith("|"):
            cells = [
                cell.strip()
                for cell in stripped.strip("|").split("|")
            ]

            # Skip Markdown table separator rows
            if all(
                re.fullmatch(r":?-{3,}:?", cell)
                for cell in cells
            ):
                continue

            line = " • ".join(cell for cell in cells if cell)

        lines.append(line.rstrip())

    # Remove excessive blank lines
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text)

    return text.strip()


# Groq AI chatbot endpoint
@app.route("/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True) or {}
    question = data.get("message", "")

    if not isinstance(question, str):
        return jsonify({
            "reply": "Please enter a valid question."
        }), 400

    question = question.strip()

    if not question:
        return jsonify({
            "reply": "Please enter a question."
        }), 400

    if len(question) > 1000:
        return jsonify({
            "reply": "Please keep your question under 1000 characters."
        }), 400

    if client is None:
        app.logger.error("GROQ_API_KEY is not configured.")

        return jsonify({
            "reply": "The AI service is not configured. Please try again later."
        }), 503

    try:
        response = client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are PawPal, a friendly pet-care assistant. "
                        "Answer like a clear, helpful ChatGPT response. "
                        "Use simple language and consistent formatting. "
                        "Start with a direct answer in one short paragraph. "
                        "Use short section headings only when needed. "
                        "Use bullet points only for lists of useful tips "
                        "or multiple items. Do not turn every sentence "
                        "into a bullet point. Use numbered lists only "
                        "for instructions that must be followed in order. "
                        "Keep paragraphs short and separate sections with "
                        "a blank line. Avoid tables, horizontal lines, "
                        "excessive headings, emojis, and long introductions. "
                        "Keep the answer focused on the user's question. "
                        "Use Markdown bold sparingly for important terms. "
                        "For simple questions, answer in 1-3 sentences. "
                        "For detailed questions, provide enough explanation "
                        "without unnecessary repetition. "
                        "Give general information about pet feeding, "
                        "grooming, behaviour, exercise, and everyday care. "
                        "Never diagnose illnesses or prescribe medicines. "
                        "For serious symptoms or emergencies, advise "
                        "contacting a veterinarian promptly. "
                        "Never recommend unsafe foods or treatments. "
                        "If a question is unrelated to pet care, politely "
                        "guide the user back to pet-related topics."
                    )
                },
                {
                    "role": "user",
                    "content": question
                }
            ],
            max_completion_tokens=1024
        )

        reply = response.choices[0].message.content
        reply = clean_response(reply)

        return jsonify({"reply": reply})

    except Exception:
        app.logger.exception("Groq API request failed")

        return jsonify({
            "reply": (
                "Sorry, I couldn't reach the AI service. "
                "Please try again shortly."
            )
        }), 502


# Run the application locally
if __name__ == "__main__":
    app.run(debug=True)

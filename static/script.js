
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessages = document.getElementById("chat-messages");
const sendButton = chatForm.querySelector(".send-button");
const suggestionButtons = document.querySelectorAll(".suggestion");

// Escape HTML so AI responses cannot inject arbitrary HTML.
function escapeHtml(text) {
    return text.replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// Format common Markdown into readable chatbot content.
function formatInline(text) {
    return text
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/__(.+?)__/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
}

function formatMarkdown(text) {
    const lines = escapeHtml(text).split(/\r?\n/);
    const output = [];
    let paragraph = [];
    let listType = null;
    let inCode = false;
    let codeLines = [];

    function flushParagraph() {
        if (paragraph.length) {
            output.push(
                "<p>" +
                paragraph.map(formatInline).join("<br>") +
                "</p>"
            );
            paragraph = [];
        }
    }

    function closeList() {
        if (listType) {
            output.push(`</${listType}>`);
            listType = null;
        }
    }

    function isSpecial(line, index) {
        return (
            !line.trim() ||
            /^#{1,6}\s/.test(line) ||
            /^\s*[-*_]{3,}\s*$/.test(line) ||
            /^\s*[-*+]\s+/.test(line) ||
            /^\s*\d+[.)]\s+/.test(line) ||
            (line.trim().startsWith("|") &&
             index + 1 < lines.length &&
             /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[index + 1]))
        );
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Fenced code blocks
        if (line.trim().startsWith("```")) {
            flushParagraph();
            closeList();

            if (!inCode) {
                inCode = true;
                codeLines = [];
            } else {
                output.push(
                    "<pre><code>" + codeLines.join("\n") +
                    "</code></pre>"
                );
                inCode = false;
            }
            continue;
        }

        if (inCode) {
            codeLines.push(line);
            continue;
        }

        // Markdown tables
        if (
            line.trim().startsWith("|") &&
            i + 1 < lines.length &&
            /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1])
        ) {
            flushParagraph();
            closeList();

            const parseCells = (row) =>
                row.trim().replace(/^\||\|$/g, "")
                    .split("|").map(cell => cell.trim());

            const headers = parseCells(line);
            i++; // Skip separator row

            let table = "<div class='table-wrap'><table><thead><tr>";
            headers.forEach(cell => {
                table += `<th>${formatInline(cell)}</th>`;
            });
            table += "</tr></thead><tbody>";

            while (
                i + 1 < lines.length &&
                lines[i + 1].trim().startsWith("|")
            ) {
                const cells = parseCells(lines[++i]);
                table += "<tr>";

                headers.forEach((_, j) => {
                    table += `<td>${formatInline(cells[j] || "")}</td>`;
                });

                table += "</tr>";
            }

            table += "</tbody></table></div>";
            output.push(table);
            continue;
        }

        // Blank lines
        if (!line.trim()) {
            flushParagraph();
            closeList();
            continue;
        }

        // Headings
        const heading = line.match(/^(#{1,6})\s+(.+)$/);
        if (heading) {
            flushParagraph();
            closeList();
            const level = heading[1].length;
            output.push(
                `<h${level}>${formatInline(heading[2])}</h${level}>`
            );
            continue;
        }

        // Horizontal rules
        if (/^\s*([-*_])\s*\1\s*\1[\s*_ -]*$/.test(line)) {
            flushParagraph();
            closeList();
            output.push("<hr>");
            continue;
        }

        // Bullet lists
        const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
        if (bullet) {
            flushParagraph();
            if (listType !== "ul") {
                closeList();
                output.push("<ul>");
                listType = "ul";
            }
            output.push(`<li>${formatInline(bullet[1])}</li>`);
            continue;
        }

        // Numbered lists
        const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
        if (numbered) {
            flushParagraph();
            if (listType !== "ol") {
                closeList();
                output.push("<ol>");
                listType = "ol";
            }
            output.push(`<li>${formatInline(numbered[1])}</li>`);
            continue;
        }

        if (listType) closeList();

        // Join ordinary lines into paragraphs.
        if (isSpecial(line, i)) {
            flushParagraph();
        }
        paragraph.push(line);
    }

    if (inCode) {
        output.push(
            "<pre><code>" + codeLines.join("\n") + "</code></pre>"
        );
    }

    flushParagraph();
    closeList();

    return output.join("");
}

function addMessage(text, sender) {
    const message = document.createElement("div");
    message.className = `message ${sender}-message`;

    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.textContent = sender === "bot" ? "🐶" : "💚";

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    const name = document.createElement("span");
    name.className = "message-name";
    name.textContent = sender === "bot" ? "PawPal" : "You";

    const content = document.createElement("div");
    content.className = "message-content";

    if (sender === "bot") {
        content.innerHTML = formatMarkdown(text);
    } else {
        content.textContent = text;
    }

    bubble.appendChild(name);
    bubble.appendChild(content);
    message.appendChild(avatar);
    message.appendChild(bubble);

    chatMessages.appendChild(message);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showTypingIndicator() {
    const typing = document.createElement("div");
    typing.className = "typing";
    typing.textContent = "PawPal is preparing a reply...";
    chatMessages.appendChild(typing);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return typing;
}

async function sendMessage(question) {
    const cleanQuestion = question.trim();

    if (!cleanQuestion || sendButton.disabled) return;

    addMessage(cleanQuestion, "user");
    chatInput.value = "";
    sendButton.disabled = true;

    const typing = showTypingIndicator();

    try {
        const response = await fetch("/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: cleanQuestion })
        });

        const data = await response.json();

        addMessage(
            data.reply || "Sorry, I couldn't generate a reply.",
            "bot"
        );
    } catch (error) {
        console.error("Chat request failed:", error);
        addMessage(
            "I couldn't connect to the server. Please try again.",
            "bot"
        );
    } finally {
        typing.remove();
        sendButton.disabled = false;
        chatInput.focus();
    }
}

chatForm.addEventListener("submit", function (event) {
    event.preventDefault();
    sendMessage(chatInput.value);
});

suggestionButtons.forEach((button) => {
    button.addEventListener("click", function () {
        sendMessage(button.dataset.question);
    });
});

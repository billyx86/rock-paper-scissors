const STATS_KEY = "rps-stats-v1";

let playerScore = 0;
let computerScore = 0;

// DOM

const playerRock = document.getElementById("rock");
const playerPaper = document.getElementById("paper");
const playerScissors = document.getElementById("scissors");
const resetButton = document.getElementById("reset");

const scoreDiv = document.getElementById("score");
const resultOut = document.getElementById("result-out");
const statsOut = document.getElementById("stats");

// Guarded localStorage accessor (#16): returns null when storage is
// undefined or blocked so the game always plays without throwing.
function getStorage() {
    try {
        if (typeof localStorage === "undefined" || localStorage === null) {
            return null;
        }
        if (typeof localStorage.getItem !== "function" || typeof localStorage.setItem !== "function") {
            return null;
        }
        return localStorage;
    } catch {
        return null;
    }
}

function defaultStats() {
    return { wins: 0, losses: 0, ties: 0 };
}

function toCount(value) {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

function loadStats() {
    const storage = getStorage();
    if (!storage) return defaultStats();
    try {
        const raw = storage.getItem(STATS_KEY);
        if (!raw) return defaultStats();
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            return defaultStats();
        }
        return {
            wins: toCount(parsed.wins),
            losses: toCount(parsed.losses),
            ties: toCount(parsed.ties),
        };
    } catch {
        return defaultStats();
    }
}

function saveStats(currentStats) {
    const storage = getStorage();
    if (!storage) return;
    try {
        storage.setItem(STATS_KEY, JSON.stringify(currentStats));
    } catch {
        // Ignore quota / privacy-mode write errors; keep playing in memory.
    }
}

function formatStats(currentStats) {
    return `Record: ${currentStats.wins}W – ${currentStats.losses}L – ${currentStats.ties}T`;
}

function renderStats() {
    if (statsOut) {
        statsOut.textContent = formatStats(stats);
    }
}

const stats = loadStats();
renderStats();

playerRock.addEventListener('click', function () {
    if (!(playerScore == 5 || computerScore == 5)) game("rock");
});

playerPaper.addEventListener('click', function () {
    if (!(playerScore == 5 || computerScore == 5)) game("paper");
});

playerScissors.addEventListener('click', function () {
    if (!(playerScore == 5 || computerScore == 5)) game("scissors");
});

resetButton.addEventListener('click', function () {
    resultOut.textContent = "";
    scoreDiv.textContent = "";
    playerScore = 0;
    computerScore = 0;
});

// Keyboard controls: R/P/S throw, Backspace resets (#6). The key is
// routed through the real button's click handler so the game-over lock
// and all round logic apply exactly as they do for mouse clicks.
const keyMap = {
    "r": "rock",
    "p": "paper",
    "s": "scissors",
    "backspace": "reset",
};

document.addEventListener("keydown", function (event) {
    // Ignore modifier combos (browser shortcuts, find-in-page, etc.)
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const id = keyMap[event.key.toLowerCase()];
    const button = id ? document.getElementById(id) : null;
    if (button) button.click();
});

// main code

function capitaliseFirstLetter(string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
  }

function getComputerChoice() {
    var choices = ["rock", "paper", "scissors"]
    return(choices[Math.floor(Math.random()*choices.length)]);
}

function outputResult(win, playerSelection, computerSelection) {
    if(win == true) {
        return `You win! ${capitaliseFirstLetter(playerSelection)} beats ${computerSelection}.`;
    } else {
        return `You lost! ${capitaliseFirstLetter(computerSelection)} beats ${playerSelection}.`;
    }
}

// Returns the round's outcome and message without touching the DOM (#7):
// the caller writes result-out exactly once per round so the aria-live
// region announces one message per round, never two.
function playRound(playerSelection, computerSelection) {
    playerSelection = playerSelection.toLowerCase();
    if (playerSelection === computerSelection) {
        return { outcome: "tie", message: `You tied! You both had ${playerSelection}.` };
    }
    const playerWins =
        (playerSelection === "rock" && computerSelection === "scissors") ||
        (playerSelection === "scissors" && computerSelection === "paper") ||
        (playerSelection === "paper" && computerSelection === "rock");
    if (playerWins) {
        playerScore++;
        return { outcome: "win", message: outputResult(true, playerSelection, computerSelection) };
    }
    computerScore++;
    return { outcome: "loss", message: outputResult(false, playerSelection, computerSelection) };
}

function game(playerSelection) {
    const { outcome, message: roundMessage } = playRound(playerSelection, getComputerChoice());
    if (outcome === "win") {
        stats.wins++;
    } else if (outcome === "loss") {
        stats.losses++;
    } else {
        stats.ties++;
    }
    saveStats(stats);
    renderStats();
    scoreDiv.textContent = `You: ${playerScore}, Computer: ${computerScore}`;
    // Single, last write to result-out each round (#7): the match-over
    // message wins over the round result so screen readers announce
    // exactly one message.
    let finalMessage = roundMessage;
    if(playerScore == 5) {
        finalMessage = "You win! Congratulations.";
    } else if(computerScore == 5) {
        finalMessage = "The computer wins!";
    }
    resultOut.textContent = finalMessage;
}

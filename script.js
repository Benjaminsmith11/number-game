const TOTAL_MONEY = 50;
const MAX_ROUNDS = 7;
const WIN_TARGET = 4;

const state = {
  round: 1,
  playerMoney: TOTAL_MONEY,
  systemMoney: TOTAL_MONEY,
  playerWins: 0,
  systemWins: 0,
  lockedSystemBid: 0,
  lockedSystemReason: "",
  history: [],
  started: false,
  over: false,
};

const els = {
  rulesCard: document.getElementById("rulesCard"),
  gameCard: document.getElementById("gameCard"),
  historyCard: document.getElementById("historyCard"),
  reviewCard: document.getElementById("reviewCard"),
  startBtn: document.getElementById("startBtn"),
  restartTopBtn: document.getElementById("restartTopBtn"),
  restartBottomBtn: document.getElementById("restartBottomBtn"),
  roundText: document.getElementById("roundText"),
  scoreText: document.getElementById("scoreText"),
  playerMoneyText: document.getElementById("playerMoneyText"),
  systemMoneyText: document.getElementById("systemMoneyText"),
  roundTitle: document.getElementById("roundTitle"),
  lockedText: document.getElementById("lockedText"),
  bidForm: document.getElementById("bidForm"),
  playerBid: document.getElementById("playerBid"),
  inputHint: document.getElementById("inputHint"),
  resultCard: document.getElementById("resultCard"),
  resultTitle: document.getElementById("resultTitle"),
  resultDetail: document.getElementById("resultDetail"),
  historyBody: document.getElementById("historyBody"),
  reviewContent: document.getElementById("reviewContent"),
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function average(numbers) {
  if (!numbers.length) return 0;
  return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
}

function estimatePlayerBid(roundsLeft) {
  if (state.history.length === 0) {
    return Math.ceil(state.playerMoney / roundsLeft);
  }

  const allBids = state.history.map(item => item.playerBid);
  const recentBids = state.history.slice(-3).map(item => item.playerBid);
  const avgBid = average(allBids);
  const recentAvg = average(recentBids);
  let estimate = Math.round((avgBid * 0.45) + (recentAvg * 0.55));

  // 赛点局通常玩家会更愿意加大投入。
  if (state.systemWins === 3 || state.playerWins === 3) {
    estimate += 3;
  }

  // 后期金额会更集中使用。
  if (roundsLeft <= 2) {
    estimate += 2;
  }

  return clamp(estimate, 0, state.playerMoney);
}

function decideSystemBid() {
  const roundsLeft = MAX_ROUNDS - state.round + 1;
  const estimate = estimatePlayerBid(roundsLeft);
  const systemNeeds = WIN_TARGET - state.systemWins;
  const playerNeeds = WIN_TARGET - state.playerWins;
  const avgBudget = Math.ceil(state.systemMoney / roundsLeft);
  const scoreDiff = state.systemWins - state.playerWins;

  if (state.systemMoney <= 0) {
    return { bid: 0, reason: "系统已无剩余金额，只能出 0。" };
  }

  // 最后一局：不再保留预算，尽量争胜。
  if (state.round === MAX_ROUNDS) {
    let bid;
    if (state.systemMoney > estimate) {
      bid = estimate + 1;
    } else {
      bid = state.systemMoney;
    }
    return {
      bid: clamp(bid, 0, state.systemMoney),
      reason: "最后一局，系统不再保留预算，尽量争取赢下本局。",
    };
  }

  // 玩家已经 3 胜：系统进入防守赛点，不能轻易让玩家结束游戏。
  if (state.playerWins === 3) {
    const strongBid = Math.max(avgBudget + 5, estimate + randomInt(1, 4), Math.ceil(state.systemMoney * 0.45));
    return {
      bid: clamp(strongBid, 0, state.systemMoney),
      reason: "玩家已经到赛点，系统提高投入阻止玩家直接获胜。",
    };
  }

  // 系统已经 3 胜：多数时候尝试直接结束，偶尔低出诱导玩家浪费。
  if (state.systemWins === 3) {
    if (Math.random() < 0.72) {
      const closeBid = Math.max(avgBudget + 4, estimate + randomInt(1, 3));
      return {
        bid: clamp(closeBid, 0, state.systemMoney),
        reason: "系统已经到赛点，尝试直接结束比赛。",
      };
    }

    const baitBid = randomInt(0, Math.max(1, Math.min(4, state.systemMoney)));
    return {
      bid: baitBid,
      reason: "系统已经领先到赛点，本轮选择低投入，尝试诱导玩家多花钱。",
    };
  }

  // 系统明显领先：适当节省，保留后续关键局资金。
  if (scoreDiff >= 2 && playerNeeds > 1) {
    const saveBid = randomInt(0, Math.max(2, Math.min(avgBudget, state.systemMoney)));
    return {
      bid: clamp(saveBid, 0, state.systemMoney),
      reason: "系统比分领先，本轮偏向保守，保存后续资金。",
    };
  }

  // 系统落后：提高争夺强度。
  if (scoreDiff < 0) {
    const catchUpBid = Math.max(avgBudget + 3, estimate + randomInt(0, 3));
    return {
      bid: clamp(catchUpBid, 0, state.systemMoney),
      reason: "系统比分落后，本轮提高投入尝试追回比分。",
    };
  }

  // 前两局偶尔低出，避免过早消耗。
  if (state.round <= 2 && Math.random() < 0.28) {
    const probeBid = randomInt(0, Math.max(2, Math.min(4, state.systemMoney)));
    return {
      bid: probeBid,
      reason: "前期试探局，系统选择低投入观察玩家习惯。",
    };
  }

  // 常规局：围绕平均预算和玩家历史出价做中等投入。
  let normalBid = Math.round((avgBudget * 0.55) + (estimate * 0.45)) + randomInt(-2, 3);

  // 如果系统剩余金额明显多于玩家，可以适度压制。
  if (state.systemMoney - state.playerMoney >= 8) {
    normalBid += 2;
  }

  // 如果系统剩余金额明显少于玩家，减少浪费。
  if (state.playerMoney - state.systemMoney >= 10) {
    normalBid -= 2;
  }

  return {
    bid: clamp(normalBid, 0, state.systemMoney),
    reason: "常规局，系统结合比分、剩余金额和玩家历史出价做中等投入。",
  };
}

function prepareRound() {
  const decision = decideSystemBid();
  state.lockedSystemBid = decision.bid;
  state.lockedSystemReason = decision.reason;
  els.lockedText.textContent = "系统已提前锁定本轮金额，等待你出价。";
}

function startGame() {
  state.round = 1;
  state.playerMoney = TOTAL_MONEY;
  state.systemMoney = TOTAL_MONEY;
  state.playerWins = 0;
  state.systemWins = 0;
  state.lockedSystemBid = 0;
  state.lockedSystemReason = "";
  state.history = [];
  state.started = true;
  state.over = false;

  els.rulesCard.classList.add("hidden");
  els.gameCard.classList.remove("hidden");
  els.historyCard.classList.remove("hidden");
  els.reviewCard.classList.add("hidden");
  els.resultCard.classList.add("hidden");

  prepareRound();
  updateUI();
  els.playerBid.focus();
}

function submitBid(event) {
  event.preventDefault();
  if (!state.started || state.over) return;

  const rawValue = els.playerBid.value.trim();
  const playerBid = Number(rawValue);

  if (rawValue === "" || !Number.isInteger(playerBid)) {
    els.inputHint.textContent = "请输入一个整数金额。";
    return;
  }

  if (playerBid < 0 || playerBid > state.playerMoney) {
    els.inputHint.textContent = `请输入 0 到 ${state.playerMoney} 之间的整数。`;
    return;
  }

  const systemBid = state.lockedSystemBid;
  const beforePlayerWins = state.playerWins;
  const beforeSystemWins = state.systemWins;
  const beforePlayerMoney = state.playerMoney;
  const beforeSystemMoney = state.systemMoney;

  let result = "draw";
  let resultText = "平局";

  if (playerBid > systemBid) {
    state.playerWins += 1;
    result = "player";
    resultText = "玩家胜";
  } else if (systemBid > playerBid) {
    state.systemWins += 1;
    result = "system";
    resultText = "系统胜";
  }

  state.playerMoney -= playerBid;
  state.systemMoney -= systemBid;

  state.history.push({
    round: state.round,
    playerBid,
    systemBid,
    result,
    resultText,
    beforePlayerWins,
    beforeSystemWins,
    beforePlayerMoney,
    beforeSystemMoney,
    afterPlayerWins: state.playerWins,
    afterSystemWins: state.systemWins,
    afterPlayerMoney: state.playerMoney,
    afterSystemMoney: state.systemMoney,
    systemReason: state.lockedSystemReason,
  });

  showRoundResult(playerBid, systemBid, resultText);

  const shouldEnd = state.playerWins >= WIN_TARGET || state.systemWins >= WIN_TARGET || state.round >= MAX_ROUNDS;

  if (shouldEnd) {
    endGame();
  } else {
    state.round += 1;
    prepareRound();
    els.playerBid.value = "";
  }

  updateUI();
}

function showRoundResult(playerBid, systemBid, resultText) {
  els.resultCard.classList.remove("hidden");
  els.resultTitle.textContent = `第 ${state.round} 局：${resultText}`;
  els.resultDetail.innerHTML = `你出 <strong>${playerBid}</strong> 元，系统出 <strong>${systemBid}</strong> 元。双方金额均已扣除。`;
}

function updateUI() {
  els.roundText.textContent = `第 ${state.round} / ${MAX_ROUNDS} 局`;
  els.scoreText.textContent = `玩家 ${state.playerWins} : ${state.systemWins} 系统`;
  els.playerMoneyText.textContent = `${state.playerMoney} 元`;
  els.systemMoneyText.textContent = `${state.systemMoney} 元`;
  els.roundTitle.textContent = `第 ${state.round} 局`;
  els.playerBid.max = state.playerMoney;
  els.playerBid.placeholder = `输入 0-${state.playerMoney}`;
  els.inputHint.textContent = `请输入 0 到 ${state.playerMoney} 之间的整数。`;

  renderHistory();
}

function renderHistory() {
  if (state.history.length === 0) {
    els.historyBody.innerHTML = `<tr><td colspan="6">暂无记录，开始第一局后会显示。</td></tr>`;
    return;
  }

  els.historyBody.innerHTML = state.history.map(item => {
    const moneyText = `玩家 ${item.afterPlayerMoney} / 系统 ${item.afterSystemMoney}`;
    const scoreText = `${item.afterPlayerWins} : ${item.afterSystemWins}`;
    return `
      <tr>
        <td>第 ${item.round} 局</td>
        <td>${item.playerBid}</td>
        <td>${item.systemBid}</td>
        <td>${item.resultText}</td>
        <td>${moneyText}</td>
        <td>${scoreText}</td>
      </tr>
    `;
  }).join("");
}

function getFinalWinnerText() {
  if (state.playerWins >= WIN_TARGET) return "玩家获胜";
  if (state.systemWins >= WIN_TARGET) return "系统获胜";
  if (state.playerWins > state.systemWins) return "玩家获胜";
  if (state.systemWins > state.playerWins) return "系统获胜";
  return "整场平局";
}

function endGame() {
  state.over = true;
  els.bidForm.classList.add("hidden");
  els.lockedText.textContent = "游戏已结束。";
  els.reviewCard.classList.remove("hidden");
  els.reviewContent.innerHTML = generateReview();
}

function generateReview() {
  const winner = getFinalWinnerText();
  const playerSpent = TOTAL_MONEY - state.playerMoney;
  const systemSpent = TOTAL_MONEY - state.systemMoney;
  const playerWinRounds = state.history.filter(item => item.result === "player");
  const systemWinRounds = state.history.filter(item => item.result === "system");
  const drawRounds = state.history.filter(item => item.result === "draw");
  const highCostWins = playerWinRounds.filter(item => item.playerBid - item.systemBid >= 5);
  const closeLosses = systemWinRounds.filter(item => item.systemBid - item.playerBid <= 2);
  const lowBidLosses = systemWinRounds.filter(item => item.playerBid <= 3);
  const criticalRounds = state.history.filter(item => (
    item.beforePlayerWins === 3 ||
    item.beforeSystemWins === 3 ||
    item.round >= 6
  ));

  const notes = [];

  if (winner === "玩家获胜") {
    notes.push("你赢下了整场游戏，说明你的关键局投入整体有效。下一步可以尝试降低赢局成本，用更少的钱赢下必要局。");
  } else if (winner === "系统获胜") {
    notes.push("系统赢下了整场游戏。你可以重点回看前中期是否有几局投入过高，导致后期关键局资金不足。");
  } else {
    notes.push("整场平局。你没有输掉比赛，但也没有形成 4 胜优势，可以尝试在关键局更果断地投入。");
  }

  if (highCostWins.length > 0) {
    const rounds = highCostWins.map(item => `第 ${item.round} 局`).join("、");
    notes.push(`${rounds} 你虽然赢了，但领先系统出价较多，属于成本偏高的赢局。`);
  }

  if (closeLosses.length > 0) {
    const rounds = closeLosses.map(item => `第 ${item.round} 局`).join("、");
    notes.push(`${rounds} 你只差很小金额就能赢下，本质上是接近成功的判断。`);
  }

  if (lowBidLosses.length > 0 && state.playerWins < state.systemWins) {
    const rounds = lowBidLosses.map(item => `第 ${item.round} 局`).join("、");
    notes.push(`${rounds} 你投入较低并输掉，可能是在让局保存资金；如果当时比分落后，这类让局风险会比较高。`);
  }

  if (criticalRounds.length > 0) {
    const summary = criticalRounds.map(item => {
      return `第 ${item.round} 局你出 ${item.playerBid}，系统出 ${item.systemBid}，结果：${item.resultText}`;
    }).join("；");
    notes.push(`关键局回顾：${summary}。`);
  }

  if (state.playerMoney === 0 && state.round < MAX_ROUNDS) {
    notes.push("你较早用完了所有金额，后续会失去主动权。这个游戏里，保留后手资金非常重要。");
  } else if (state.playerMoney > state.systemMoney + 8 && winner !== "玩家获胜") {
    notes.push("你结束时剩余金额明显多于系统，但没有转化成胜局，说明部分关键局可能投入不足。剩钱不是目标，赢下必要局才是目标。");
  } else if (state.systemMoney > state.playerMoney + 8 && winner === "系统获胜") {
    notes.push("系统结束时还保留了明显金额优势，说明你在前面几局的资金消耗压力较大。后续可以试着用低价试探减少浪费。");
  }

  const avgPlayerBid = state.history.length ? (playerSpent / state.history.length).toFixed(1) : 0;
  const avgSystemBid = state.history.length ? (systemSpent / state.history.length).toFixed(1) : 0;

  return `
    <div class="review-summary">
      <h3>${winner}</h3>
      <p>最终比分：<strong>玩家 ${state.playerWins} : ${state.systemWins} 系统</strong></p>
      <p>总消耗：玩家 ${playerSpent} 元，系统 ${systemSpent} 元。平均每局出价：玩家 ${avgPlayerBid} 元，系统 ${avgSystemBid} 元。</p>
      <p>玩家赢 ${playerWinRounds.length} 局，系统赢 ${systemWinRounds.length} 局，平局 ${drawRounds.length} 局。</p>
    </div>
    <h3>复盘建议</h3>
    <ul class="review-list">
      ${notes.map(note => `<li>${note}</li>`).join("")}
    </ul>
    <h3>系统策略说明</h3>
    <p>系统每局开始时会根据当前比分、双方剩余金额、剩余局数和你的历史出价习惯提前锁定金额。你提交金额后，系统不会再重新计算。</p>
  `;
}

els.startBtn.addEventListener("click", startGame);
els.restartTopBtn.addEventListener("click", startGame);
els.restartBottomBtn.addEventListener("click", startGame);
els.bidForm.addEventListener("submit", submitBid);

renderHistory();

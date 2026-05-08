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
  lockedSystemPlan: "",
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
  phaseText: document.getElementById("phaseText"),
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
  if (max < min) return min;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function average(numbers) {
  if (!numbers.length) return 0;
  return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
}

function isGameOver() {
  return state.playerWins >= WIN_TARGET || state.systemWins >= WIN_TARGET || state.round > MAX_ROUNDS;
}

function roundsLeftNow() {
  return MAX_ROUNDS - state.round + 1;
}

function playerMustWinEveryRemainingRound() {
  return state.playerWins + roundsLeftNow() <= state.systemWins;
}

function systemMustWinEveryRemainingRound() {
  return state.systemWins + roundsLeftNow() <= state.playerWins;
}

function estimatePlayerBid() {
  const roundsLeft = roundsLeftNow();

  if (state.history.length === 0) {
    return Math.ceil(state.playerMoney / roundsLeft);
  }

  const allBids = state.history.map(item => item.playerBid);
  const recentBids = state.history.slice(-3).map(item => item.playerBid);
  const avgBid = average(allBids);
  const recentAvg = average(recentBids);

  const playerWonLast = state.history[state.history.length - 1]?.result === "player";
  const playerLostLast = state.history[state.history.length - 1]?.result === "system";
  const playerAtRisk = state.systemWins === 3 || systemMustWinEveryRemainingRound();
  const playerCanClose = state.playerWins === 3;

  let estimate = Math.round((avgBid * 0.35) + (recentAvg * 0.45) + (state.playerMoney / roundsLeft * 0.20));

  if (playerAtRisk) estimate += 5;
  if (playerCanClose) estimate += 3;
  if (roundsLeft <= 2) estimate += 3;
  if (playerLostLast) estimate += 2;
  if (playerWonLast && state.playerMoney < state.systemMoney) estimate -= 1;

  return clamp(estimate, 0, state.playerMoney);
}

function getRoundPhaseText() {
  const roundsLeft = roundsLeftNow();
  if (state.playerWins === 3 && state.systemWins === 3) return "当前局面：决胜局。";
  if (state.playerWins === 3) return "当前局面：玩家赛点，系统必须防守。";
  if (state.systemWins === 3) return "当前局面：系统赛点，系统可能强攻也可能诱导你消耗。";
  if (roundsLeft <= 2) return "当前局面：后期关键局，资金保留和胜局都很重要。";
  if (state.playerWins > state.systemWins) return "当前局面：玩家领先，系统会尝试追回比分。";
  if (state.systemWins > state.playerWins) return "当前局面：系统领先，可能保守控局或寻找结束机会。";
  return "当前局面：比分接近，双方都在试探和争夺主动权。";
}

function maxUsefulBidToBeatPlayer() {
  const estimate = estimatePlayerBid();
  if (state.systemMoney > estimate) {
    return clamp(estimate + 1, 0, state.systemMoney);
  }
  return state.systemMoney;
}

function bidToPreserveChance() {
  const roundsLeft = roundsLeftNow();
  const minReserveRounds = Math.max(0, roundsLeft - 1);
  const reserve = Math.min(state.systemMoney, Math.max(0, minReserveRounds * 3));
  return clamp(state.systemMoney - reserve, 0, state.systemMoney);
}

function chooseWeighted(options) {
  const total = options.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;

  for (const item of options) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }

  return options[options.length - 1];
}

function decideSystemBid() {
  const roundsLeft = roundsLeftNow();
  const estimate = estimatePlayerBid();
  const avgBudget = Math.ceil(state.systemMoney / roundsLeft);
  const scoreDiff = state.systemWins - state.playerWins;
  const moneyDiff = state.systemMoney - state.playerMoney;
  const last = state.history[state.history.length - 1];

  if (state.systemMoney <= 0) {
    return {
      bid: 0,
      plan: "无资金",
      reason: "系统已无剩余金额，只能出 0。"
    };
  }

  // 最后一局或系统已经没有退路：目标是最大概率赢下本局。
  if (state.round === MAX_ROUNDS || systemMustWinEveryRemainingRound()) {
    const bid = Math.max(maxUsefulBidToBeatPlayer(), bidToPreserveChance());
    return {
      bid: clamp(bid, 0, state.systemMoney),
      plan: "生死局强攻",
      reason: "当前已经没有足够回旋空间，系统优先争取赢下本局。"
    };
  }

  // 玩家赛点：不能轻易让玩家拿到第 4 胜。
  if (state.playerWins === 3) {
    const defensiveBid = Math.max(
      estimate + randomInt(1, 4),
      Math.ceil(state.systemMoney * 0.45),
      avgBudget + 4
    );

    return {
      bid: clamp(defensiveBid, 0, state.systemMoney),
      plan: "防止玩家结束比赛",
      reason: "玩家已经到赛点，系统提高投入，优先阻止玩家直接获胜。"
    };
  }

  // 系统赛点：有概率直接结束，也有概率低投入诱导玩家消耗。
  if (state.systemWins === 3) {
    const canAffordPressure = state.systemMoney >= state.playerMoney || state.systemMoney >= 10;
    const attackChance = canAffordPressure ? 0.68 : 0.52;

    if (Math.random() < attackChance) {
      const bid = Math.max(estimate + randomInt(1, 3), avgBudget + 3);
      return {
        bid: clamp(bid, 0, state.systemMoney),
        plan: "赛点强攻",
        reason: "系统已经到赛点，尝试直接赢下整场游戏。"
      };
    }

    const bait = randomInt(0, Math.min(4, state.systemMoney));
    return {
      bid: bait,
      plan: "赛点诱导",
      reason: "系统已到赛点，本轮选择低投入，尝试诱导玩家为了防守而多花钱。"
    };
  }

  // 系统明显落后：提高投入追回，不再过度保存资金。
  if (scoreDiff <= -2) {
    const bid = Math.max(estimate + randomInt(1, 4), avgBudget + 4, Math.ceil(state.systemMoney * 0.30));
    return {
      bid: clamp(bid, 0, state.systemMoney),
      plan: "落后追分",
      reason: "系统比分落后较多，本轮提高投入尝试追回胜局。"
    };
  }

  // 系统明显领先：有时控局省钱，有时小幅压制，避免固定套路。
  if (scoreDiff >= 2) {
    const choice = chooseWeighted([
      {
        weight: 45,
        bid: randomInt(0, Math.min(4, state.systemMoney)),
        plan: "领先让局",
        reason: "系统比分领先，本轮低投入保存资金，接受丢掉一局的可能。"
      },
      {
        weight: 35,
        bid: Math.max(avgBudget, estimate + randomInt(0, 2)),
        plan: "领先压制",
        reason: "系统比分领先，但仍尝试用中等投入压制玩家，争取扩大优势。"
      },
      {
        weight: 20,
        bid: Math.max(avgBudget + 3, estimate + randomInt(2, 4)),
        plan: "领先突袭",
        reason: "系统领先时突然加压，尝试打乱玩家的资金节奏。"
      }
    ]);

    return {
      bid: clamp(choice.bid, 0, state.systemMoney),
      plan: choice.plan,
      reason: choice.reason
    };
  }

  // 开局：策略混合，不固定。
  if (state.round <= 2) {
    const choice = chooseWeighted([
      {
        weight: 35,
        bid: randomInt(0, Math.min(4, state.systemMoney)),
        plan: "开局试探",
        reason: "前期系统低投入观察玩家习惯，避免过早消耗。"
      },
      {
        weight: 40,
        bid: Math.max(4, avgBudget + randomInt(-1, 2)),
        plan: "开局均衡",
        reason: "前期系统使用接近平均预算的投入，保留后续空间。"
      },
      {
        weight: 25,
        bid: Math.max(estimate + randomInt(1, 3), avgBudget + 2),
        plan: "开局抢先手",
        reason: "前期系统尝试抢一局，建立比分压力。"
      }
    ]);

    return {
      bid: clamp(choice.bid, 0, state.systemMoney),
      plan: choice.plan,
      reason: choice.reason
    };
  }

  // 中后期比分接近：根据钱数和玩家历史来动态选择。
  const choices = [];

  choices.push({
    weight: moneyDiff >= 5 ? 35 : 20,
    bid: Math.max(estimate + randomInt(1, 3), avgBudget + 2),
    plan: "资金优势压制",
    reason: "系统资金相对充足，选择主动压制，争取用资金优势换胜局。"
  });

  choices.push({
    weight: moneyDiff <= -6 ? 35 : 22,
    bid: Math.max(0, avgBudget + randomInt(-3, 1)),
    plan: "资金劣势控损",
    reason: "系统资金压力较大，本轮控制消耗，避免后续完全失去反制能力。"
  });

  choices.push({
    weight: 28,
    bid: Math.round((avgBudget * 0.55) + (estimate * 0.45)) + randomInt(-2, 3),
    plan: "中盘均衡",
    reason: "系统结合平均预算、玩家历史出价和当前比分，选择中等投入。"
  });

  if (last && last.playerBid >= estimate + 3) {
    choices.push({
      weight: 18,
      bid: randomInt(0, Math.min(3, state.systemMoney)),
      plan: "惩罚高消耗倾向",
      reason: "玩家近期出价偏高，系统本轮尝试低投入，让玩家可能继续消耗。"
    });
  }

  const choice = chooseWeighted(choices);
  return {
    bid: clamp(choice.bid, 0, state.systemMoney),
    plan: choice.plan,
    reason: choice.reason
  };
}

function prepareRound() {
  const decision = decideSystemBid();
  state.lockedSystemBid = decision.bid;
  state.lockedSystemReason = decision.reason;
  state.lockedSystemPlan = decision.plan;

  els.lockedText.textContent = "系统已提前锁定本轮金额，等待你出价。";
  els.phaseText.textContent = getRoundPhaseText();
}

function resetState() {
  state.round = 1;
  state.playerMoney = TOTAL_MONEY;
  state.systemMoney = TOTAL_MONEY;
  state.playerWins = 0;
  state.systemWins = 0;
  state.lockedSystemBid = 0;
  state.lockedSystemReason = "";
  state.lockedSystemPlan = "";
  state.history = [];
  state.started = true;
  state.over = false;
}

function startGame() {
  resetState();

  els.rulesCard.classList.add("hidden");
  els.gameCard.classList.remove("hidden");
  els.historyCard.classList.remove("hidden");
  els.reviewCard.classList.add("hidden");
  els.resultCard.classList.add("hidden");

  // 这里是本次修复重点：每次重新开始都强制恢复输入区和输入框。
  els.bidForm.classList.remove("hidden");
  els.bidForm.style.display = "";
  els.playerBid.disabled = false;
  els.playerBid.value = "";
  els.playerBid.min = "0";

  prepareRound();
  updateUI();

  setTimeout(() => {
    els.playerBid.focus();
  }, 50);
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
    systemPlan: state.lockedSystemPlan,
    roundsLeftAfter: MAX_ROUNDS - state.round
  });

  showRoundResult(playerBid, systemBid, resultText);

  const shouldEnd = state.playerWins >= WIN_TARGET || state.systemWins >= WIN_TARGET || state.round >= MAX_ROUNDS;

  if (shouldEnd) {
    endGame();
  } else {
    state.round += 1;
    els.playerBid.value = "";
    prepareRound();
  }

  updateUI();
}

function showRoundResult(playerBid, systemBid, resultText) {
  els.resultCard.classList.remove("hidden");
  els.resultTitle.textContent = `第 ${state.round} 局：${resultText}`;
  els.resultDetail.innerHTML = `你出 <strong>${playerBid}</strong> 元，系统出 <strong>${systemBid}</strong> 元。双方金额均已扣除。系统本局策略：<strong>${state.lockedSystemPlan}</strong>。`;
}

function updateUI() {
  els.roundText.textContent = `第 ${Math.min(state.round, MAX_ROUNDS)} / ${MAX_ROUNDS} 局`;
  els.scoreText.textContent = `玩家 ${state.playerWins} : ${state.systemWins} 系统`;
  els.playerMoneyText.textContent = `${state.playerMoney} 元`;
  els.systemMoneyText.textContent = `${state.systemMoney} 元`;
  els.roundTitle.textContent = state.over ? "游戏结束" : `第 ${state.round} 局`;

  els.playerBid.max = state.playerMoney;
  els.playerBid.placeholder = `输入 0-${state.playerMoney}`;
  els.inputHint.textContent = state.over ? "游戏已结束，可以点击重新开始。" : `请输入 0 到 ${state.playerMoney} 之间的整数。`;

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
  els.playerBid.disabled = true;
  els.lockedText.textContent = "游戏已结束。";
  els.phaseText.textContent = "可以查看复盘，或重新开始。";
  els.reviewCard.classList.remove("hidden");
  els.reviewContent.innerHTML = generateReview();
}

function getOpportunityNotes() {
  const notes = [];

  const expensiveWins = state.history.filter(item => item.result === "player" && item.playerBid - item.systemBid >= 5);
  const cheapWins = state.history.filter(item => item.result === "player" && item.playerBid - item.systemBid <= 2);
  const closeLosses = state.history.filter(item => item.result === "system" && item.systemBid - item.playerBid <= 2);
  const overpaidLosses = state.history.filter(item => item.result === "system" && item.playerBid >= 8 && item.systemBid - item.playerBid >= 3);
  const badDraws = state.history.filter(item => item.result === "draw" && item.playerBid >= 6);

  if (expensiveWins.length) {
    notes.push(`${expensiveWins.map(x => `第 ${x.round} 局`).join("、")} 你赢了，但领先系统 5 元以上，属于“赢得偏贵”。这类局会削弱后期资金。`);
  }

  if (cheapWins.length) {
    notes.push(`${cheapWins.map(x => `第 ${x.round} 局`).join("、")} 你用接近系统的金额赢下，属于质量较高的赢局。`);
  }

  if (closeLosses.length) {
    notes.push(`${closeLosses.map(x => `第 ${x.round} 局`).join("、")} 你只差 1-2 元就能赢，这类局说明判断方向接近，但临门金额不足。`);
  }

  if (overpaidLosses.length) {
    notes.push(`${overpaidLosses.map(x => `第 ${x.round} 局`).join("、")} 你投入不低但仍输掉，属于比较伤的输局。后续可以在不确定局减少中高额试探。`);
  }

  if (badDraws.length) {
    notes.push(`${badDraws.map(x => `第 ${x.round} 局`).join("、")} 出现高金额平局，双方都消耗但没人得分，对领先方通常更有利，对落后方通常更不利。`);
  }

  return notes;
}

function getCriticalRoundNotes() {
  const notes = [];

  state.history.forEach(item => {
    const wasPlayerAtMatchPoint = item.beforePlayerWins === 3;
    const wasSystemAtMatchPoint = item.beforeSystemWins === 3;
    const lateRound = item.round >= 6;

    if (!wasPlayerAtMatchPoint && !wasSystemAtMatchPoint && !lateRound) return;

    let note = `第 ${item.round} 局是关键局：当时比分 ${item.beforePlayerWins}:${item.beforeSystemWins}，你剩 ${item.beforePlayerMoney}，系统剩 ${item.beforeSystemMoney}。你出 ${item.playerBid}，系统出 ${item.systemBid}，结果 ${item.resultText}。`;

    if (wasSystemAtMatchPoint && item.result === "system") {
      note += " 这一局系统直接结束比赛，你需要在系统赛点时更重视防守。";
    } else if (wasPlayerAtMatchPoint && item.result === "player") {
      note += " 这一局你成功抓住赛点，处理得比较果断。";
    } else if (lateRound && item.result === "draw") {
      note += " 后期平局会消耗双方剩余资金，但不会带来胜局，通常需要看当时谁更需要得分。";
    }

    notes.push(note);
  });

  return notes;
}

function getOverallStyleText() {
  const playerSpent = TOTAL_MONEY - state.playerMoney;
  const avgBid = state.history.length ? playerSpent / state.history.length : 0;
  const maxBid = Math.max(...state.history.map(item => item.playerBid), 0);
  const zeroOrLowBids = state.history.filter(item => item.playerBid <= 2).length;

  if (avgBid >= 8.5 || maxBid >= 18) {
    return "你的整体打法偏激进，愿意用较高金额抢胜局。优点是能制造压力，缺点是如果抢错局，后期容易资金不足。";
  }

  if (avgBid <= 4.5 || zeroOrLowBids >= 3) {
    return "你的整体打法偏保守，比较重视保存资金。优点是后期有后手，缺点是如果比分落后，低投入会让系统更容易到赛点。";
  }

  return "你的整体打法偏均衡，既有争局也有保留。后续优化重点是区分哪些局必须争，哪些局可以让。";
}

function generateReview() {
  const winner = getFinalWinnerText();
  const playerSpent = TOTAL_MONEY - state.playerMoney;
  const systemSpent = TOTAL_MONEY - state.systemMoney;
  const playerWinRounds = state.history.filter(item => item.result === "player");
  const systemWinRounds = state.history.filter(item => item.result === "system");
  const drawRounds = state.history.filter(item => item.result === "draw");
  const avgPlayerBid = state.history.length ? (playerSpent / state.history.length).toFixed(1) : 0;
  const avgSystemBid = state.history.length ? (systemSpent / state.history.length).toFixed(1) : 0;

  const notes = [];

  notes.push(getOverallStyleText());

  if (winner === "玩家获胜") {
    notes.push("你赢下了整场游戏。重点可以复盘：有没有用过高价格赢下低价值局，如果能降低赢局成本，胜率会更稳定。");
  } else if (winner === "系统获胜") {
    notes.push("系统赢下了整场游戏。你需要重点检查：是否在系统赛点前没有及时防守，或者前期消耗过高导致后期无法反制。");
  } else {
    notes.push("整场平局。你没有输，但也没有把资金转化成足够胜局。下一次可以在第 5-7 局更主动地争关键分。");
  }

  const opportunityNotes = getOpportunityNotes();
  const criticalNotes = getCriticalRoundNotes();

  const moneyComment = (() => {
    if (state.playerMoney >= state.systemMoney + 8 && winner !== "玩家获胜") {
      return "你结束时比系统剩余更多钱，但没有赢下比赛，说明你有一部分资金没有及时转化成胜局。";
    }
    if (state.systemMoney >= state.playerMoney + 8 && winner === "系统获胜") {
      return "系统结束时还保留明显资金优势，说明它在部分局用较低成本达成了目标。";
    }
    if (state.playerMoney <= 3 && state.history.length < MAX_ROUNDS) {
      return "你较早接近用完资金，后续操作空间会变小。";
    }
    return "双方资金消耗差距不算极端，胜负主要取决于关键局金额判断。";
  })();

  return `
    <div class="review-summary">
      <h3>${winner}</h3>
      <p>最终比分：<strong>玩家 ${state.playerWins} : ${state.systemWins} 系统</strong></p>
      <p>总消耗：玩家 ${playerSpent} 元，系统 ${systemSpent} 元。平均每局出价：玩家 ${avgPlayerBid} 元，系统 ${avgSystemBid} 元。</p>
      <p>玩家赢 ${playerWinRounds.length} 局，系统赢 ${systemWinRounds.length} 局，平局 ${drawRounds.length} 局。</p>
      <div class="badge-row">
        <span class="badge">玩家剩余 ${state.playerMoney} 元</span>
        <span class="badge">系统剩余 ${state.systemMoney} 元</span>
      </div>
    </div>

    <div class="review-block">
      <h3>整体判断</h3>
      <ul class="review-list">
        ${notes.map(note => `<li>${note}</li>`).join("")}
        <li>${moneyComment}</li>
      </ul>
    </div>

    <div class="review-block">
      <h3>关键局复盘</h3>
      <ul class="review-list">
        ${(criticalNotes.length ? criticalNotes : ["本局没有特别明显的赛点局，胜负主要由前中期的资金交换累积形成。"]).map(note => `<li>${note}</li>`).join("")}
      </ul>
    </div>

    <div class="review-block">
      <h3>机会与问题</h3>
      <ul class="review-list">
        ${(opportunityNotes.length ? opportunityNotes : ["这局没有特别明显的高成本赢局或接近输局，整体出价比较平稳。"]).map(note => `<li>${note}</li>`).join("")}
      </ul>
    </div>

    <div class="review-block">
      <h3>系统策略说明</h3>
      <p>系统每局开始时会先锁定金额。锁定依据包括当前比分、双方剩余金额、剩余局数、赛点状态以及你的历史出价习惯。你提交金额后，系统不会再重新计算。</p>
      <p>本版本系统不再使用单一套路，而是在开局试探、比分领先控局、落后追分、赛点强攻、赛点诱导、资金优势压制等策略之间切换。</p>
    </div>
  `;
}

els.startBtn.addEventListener("click", startGame);
els.restartTopBtn.addEventListener("click", startGame);
els.restartBottomBtn.addEventListener("click", startGame);
els.bidForm.addEventListener("submit", submitBid);

renderHistory();

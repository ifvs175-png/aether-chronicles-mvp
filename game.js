"use strict";

const SAVE_KEY = "aether-chronicles-mvp-v1";
const MAX_OFFLINE_MS = 8 * 60 * 60 * 1000;
const ZONES = [
  {
    id: "mistwood",
    name: "Bosque de Nimbo",
    subtitle: "Raízes suspensas",
    glyph: "❋",
    color: "#9bb49a",
    danger: "BAIXA",
    level: 1,
    description: "Árvores antigas crescem de cabeça para baixo sobre o mar de nuvens. Algo observa entre as raízes.",
    enemy: "Sentinela da Bruma",
    enemyHp: 54,
    xp: 34,
    gold: 21,
    shards: 1
  },
  {
    id: "glasscliffs",
    name: "Falésias de Vidro",
    subtitle: "Ventos cortantes",
    glyph: "◇",
    color: "#a4c4c0",
    danger: "MÉDIA",
    level: 2,
    description: "Cristais ressoam quando o vento muda. As trilhas são estreitas, mas brilham com fragmentos raros.",
    enemy: "Lince Prismático",
    enemyHp: 78,
    xp: 51,
    gold: 33,
    shards: 2
  },
  {
    id: "sunkencrater",
    name: "Cratera Solar",
    subtitle: "Calor adormecido",
    glyph: "☼",
    color: "#d3a079",
    danger: "ALTA",
    level: 4,
    description: "Um antigo impacto deixou o céu em brasa. O coração da cratera ainda pulsa sob a pedra.",
    enemy: "Vigia Ígneo",
    enemyHp: 112,
    xp: 78,
    gold: 51,
    shards: 3
  }
];

const DEFAULT_STATE = {
  player: { level: 1, xp: 0, gold: 90, shards: 0, hp: 100, maxHp: 100, build: "sentinel" },
  selectedZone: "mistwood",
  expedition: null,
  activities: [{ text: "Você chegou às Ilhas de Veyra.", time: "Agora", symbol: "✦" }]
};

let state = loadState();
let encounter = null;
let encounterTimer = null;
let evadeUntil = 0;
let skillReadyAt = 0;
let toastTimer = null;

const $ = (id) => document.getElementById(id);
const elements = {
  zones: $("zone-list"),
  currentZoneName: $("current-zone-name"),
  currentZoneDescription: $("current-zone-description"),
  zoneDanger: $("zone-danger"),
  landscape: $("landscape"),
  exploreButton: $("explore-button"),
  levelLabel: $("level-label"),
  xpLabel: $("xp-label"),
  xpMeter: $("xp-meter"),
  healthLabel: $("health-label"),
  healthMeter: $("health-meter"),
  goldValue: $("gold-value"),
  shardValue: $("shard-value"),
  combatTitle: $("combat-title"),
  combatCopy: $("combat-copy"),
  combatIndicator: $("combat-indicator"),
  enemyPanel: $("enemy-panel"),
  enemyName: $("enemy-name"),
  enemyHealthLabel: $("enemy-health-label"),
  enemyHealthMeter: $("enemy-health-meter"),
  combatHint: $("combat-hint"),
  attackButton: $("attack-button"),
  skillButton: $("skill-button"),
  dodgeButton: $("dodge-button"),
  buildBonus: $("build-bonus"),
  expeditionCard: $("expedition-card"),
  activityList: $("activity-list"),
  saveStatus: $("save-status"),
  toast: $("toast"),
  resultDialog: $("result-dialog"),
  resultTitle: $("result-title"),
  resultCopy: $("result-copy"),
  resultRewards: $("result-rewards")
};

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return cloneDefaultState();
    const saved = JSON.parse(raw);
    const fresh = cloneDefaultState();
    return {
      ...fresh,
      ...saved,
      player: { ...fresh.player, ...(saved.player || {}) },
      activities: Array.isArray(saved.activities) ? saved.activities.slice(0, 8) : fresh.activities
    };
  } catch (error) {
    console.error("Não foi possível carregar o salvamento local.", error);
    window.addEventListener("DOMContentLoaded", () => showToast("O salvamento estava inválido; uma nova aventura foi iniciada."), { once: true });
    return cloneDefaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    elements.saveStatus.textContent = "Salvo neste dispositivo";
  } catch (error) {
    console.error("Não foi possível salvar a aventura neste dispositivo.", error);
    elements.saveStatus.textContent = "Falha ao salvar";
    showToast("Não foi possível salvar. Verifique o armazenamento do navegador.");
  }
}

function currentZone() {
  return ZONES.find((zone) => zone.id === state.selectedZone) || ZONES[0];
}

function xpToNextLevel(level = state.player.level) {
  return Math.round(100 * Math.pow(1.32, level - 1));
}

function isZoneUnlocked(zone) {
  return state.player.level >= zone.level;
}

function render() {
  renderZones();
  renderCharacter();
  renderCombat();
  renderExpedition();
  renderActivities();
}

function renderZones() {
  elements.zones.innerHTML = "";
  for (const zone of ZONES) {
    const unlocked = isZoneUnlocked(zone);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `zone-card${zone.id === state.selectedZone ? " selected" : ""}${unlocked ? "" : " locked"}`;
    button.disabled = !unlocked || Boolean(encounter);
    button.style.setProperty("--zone-color", zone.color);
    button.setAttribute("aria-pressed", String(zone.id === state.selectedZone));
    button.innerHTML = `
      <div class="zone-card-top"><span class="zone-glyph" aria-hidden="true">${zone.glyph}</span><span class="zone-rank">${unlocked ? `NÍVEL ${zone.level}+` : `<span class="zone-lock">BLOQUEADA · NV. ${zone.level}</span>`}</span></div>
      <h3>${zone.name}</h3><p>${zone.subtitle}</p>`;
    button.addEventListener("click", () => selectZone(zone.id));
    elements.zones.append(button);
  }

  const zone = currentZone();
  elements.currentZoneName.textContent = zone.name;
  elements.currentZoneDescription.textContent = zone.description;
  elements.zoneDanger.textContent = `AMEAÇA · ${zone.danger}`;
  elements.landscape.style.background = zone.id === "sunkencrater"
    ? "linear-gradient(180deg,#493d36 0%,#79513d 49%,#8d6847 50%,#3d3428 100%)"
    : zone.id === "glasscliffs"
      ? "linear-gradient(180deg,#294143 0%,#526f70 49%,#84908a 50%,#35433e 100%)"
      : "";
}

function renderCharacter() {
  const player = state.player;
  const next = xpToNextLevel();
  $("level-label").textContent = `NV. ${player.level}`;
  $("xp-label").textContent = `${player.xp} / ${next}`;
  elements.xpMeter.style.width = `${Math.min(100, (player.xp / next) * 100)}%`;
  elements.healthLabel.textContent = `${Math.max(0, player.hp)} / ${player.maxHp}`;
  elements.healthMeter.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100))}%`;
  $("gold-value").textContent = player.gold.toLocaleString("pt-BR");
  $("shard-value").textContent = player.shards.toLocaleString("pt-BR");

  document.querySelectorAll(".build-option").forEach((button) => {
    const selected = button.dataset.build === player.build;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  elements.buildBonus.innerHTML = player.build === "sentinel"
    ? "<span>✦</span> Guardião: recebe 30% menos dano dos ataques inimigos."
    : "<span>✦</span> Errante: ataques causam 35% mais dano.";
}

function renderCombat() {
  const active = Boolean(encounter);
  elements.enemyPanel.hidden = !active;
  elements.combatIndicator.classList.toggle("active", active);
  elements.combatIndicator.textContent = active ? "●" : "○";
  elements.exploreButton.disabled = active || Boolean(state.expedition);
  elements.exploreButton.innerHTML = active
    ? "<span>Encontro em andamento</span><span>…</span>"
    : state.expedition
      ? "<span>Expedição em andamento</span><span>◷</span>"
      : "<span>Explorar a área</span><span aria-hidden=\"true\">→</span>";
  elements.combatTitle.textContent = active ? "Combate na região" : "Pronto para partir";
  elements.combatCopy.textContent = active
    ? "Use seus comandos para vencer antes que a criatura ataque."
    : "Explore uma área para encontrar criaturas e segredos.";
  if (!active) return;

  elements.enemyName.textContent = encounter.name;
  elements.enemyHealthLabel.textContent = `${Math.max(0, encounter.hp)} / ${encounter.maxHp}`;
  elements.enemyHealthMeter.style.width = `${Math.max(0, (encounter.hp / encounter.maxHp) * 100)}%`;
  elements.attackButton.disabled = encounter.playerActionPending;
  elements.dodgeButton.disabled = encounter.playerActionPending;
  const coolingDown = Date.now() < skillReadyAt;
  elements.skillButton.disabled = encounter.playerActionPending || coolingDown;
  elements.skillButton.innerHTML = coolingDown
    ? `Habilidade <kbd>${Math.ceil((skillReadyAt - Date.now()) / 1000)}s</kbd>`
    : "Habilidade <kbd>2</kbd>";
}

function renderExpedition() {
  const expedition = state.expedition;
  if (!expedition) {
    elements.expeditionCard.innerHTML = `
      <div class="expedition-content">
        <div class="expedition-info"><span class="expedition-icon" aria-hidden="true">⌁</span><span><h3>Prepare uma jornada</h3><p>Escolha uma área. Seu viajante continua explorando mesmo quando você sai.</p></span></div>
        <div class="expedition-form">
          <label class="visually-hidden" for="expedition-duration">Duração da expedição</label>
          <select class="duration-select" id="expedition-duration"><option value="1">1 hora</option><option value="4">4 horas</option><option value="8">8 horas</option></select>
          <button class="small-button" id="start-expedition" type="button" ${encounter ? "disabled" : ""}>Enviar viajante ↗</button>
        </div>
      </div>`;
    $("start-expedition").addEventListener("click", () => startExpedition(Number($("expedition-duration").value)));
    return;
  }

  const zone = ZONES.find((item) => item.id === expedition.zoneId) || ZONES[0];
  const plannedMs = expedition.durationHours * 60 * 60 * 1000;
  const elapsedMs = Math.max(0, Math.min(Date.now() - expedition.startedAt, plannedMs, MAX_OFFLINE_MS));
  const progress = Math.min(100, (elapsedMs / plannedMs) * 100);
  const left = Math.max(0, plannedMs - elapsedMs);
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  const projectedXp = Math.floor(elapsedMinutes * (4 + zone.xp / 17));
  const projectedGold = Math.floor(elapsedMinutes * (3 + zone.gold / 12));
  elements.expeditionCard.innerHTML = `
    <div class="expedition-content">
      <div class="expedition-info"><span class="expedition-icon" aria-hidden="true">⌁</span><span><h3>Explorando ${zone.name}</h3><p>A expedição continua enquanto você estiver fora. Resgate a qualquer momento; o progresso para no limite escolhido.</p></span></div>
      <button class="small-button" id="claim-expedition" type="button">Resgatar</button>
    </div>
    <div class="expedition-running">
      <div class="expedition-progress-row"><span>Progresso <b>${formatDuration(elapsedMs)}</b></span><span>${left > 0 ? `Limite em ${formatDuration(left)}` : "Limite atingido"}</span></div>
      <div class="meter expedition-meter"><span style="width:${progress}%"></span></div>
      <div class="expedition-running-foot"><span class="expedition-rewards">Estimativa: ✦ ${projectedXp} XP &nbsp; ◈ ${projectedGold} coroas</span><span class="section-note">Máx. ${Math.min(8, expedition.durationHours)}h</span></div>
    </div>`;
  $("claim-expedition").addEventListener("click", claimExpedition);
}

function renderActivities() {
  elements.activityList.innerHTML = "";
  if (state.activities.length === 0) {
    elements.activityList.innerHTML = '<li class="empty-activity"><span>·</span><span>Suas descobertas aparecerão aqui.</span></li>';
    return;
  }
  for (const activity of state.activities.slice(0, 5)) {
    const item = document.createElement("li");
    item.innerHTML = `<span class="activity-symbol">${activity.symbol || "✦"}</span><span>${escapeHtml(activity.text)}<small class="activity-time">${escapeHtml(activity.time || "Agora")}</small></span>`;
    elements.activityList.append(item);
  }
}

function selectZone(zoneId) {
  const zone = ZONES.find((item) => item.id === zoneId);
  if (!zone || !isZoneUnlocked(zone) || encounter || state.expedition) return;
  state.selectedZone = zoneId;
  addActivity(`Você seguiu para ${zone.name}.`, "⌖");
  saveState();
  render();
}

function startEncounter() {
  if (encounter || state.expedition) return;
  if (state.player.hp <= 0) state.player.hp = Math.ceil(state.player.maxHp * 0.6);
  const zone = currentZone();
  encounter = {
    name: zone.enemy,
    hp: zone.enemyHp,
    maxHp: zone.enemyHp,
    nextAttackAt: Date.now() + 2600,
    playerActionPending: false
  };
  elements.combatHint.textContent = "A criatura se aproxima. Escolha sua ação.";
  encounterTimer = window.setInterval(updateEncounter, 200);
  addActivity(`Um ${zone.enemy} surgiu em ${zone.name}.`, "!");
  render();
}

function updateEncounter() {
  if (!encounter) return;
  if (Date.now() >= encounter.nextAttackAt) {
    if (Date.now() < evadeUntil) {
      elements.combatHint.textContent = "Esquiva perfeita! Você evitou o golpe.";
      addActivity("Você esquivou do ataque inimigo.", "↗");
    } else {
      const zone = currentZone();
      const baseDamage = 12 + zone.level * 3;
      const damage = state.player.build === "sentinel" ? Math.ceil(baseDamage * 0.7) : baseDamage;
      state.player.hp = Math.max(0, state.player.hp - damage);
      elements.combatHint.textContent = `Você recebeu ${damage} de dano.`;
      if (state.player.hp <= 0) {
        finishEncounter(false);
        return;
      }
    }
    encounter.nextAttackAt = Date.now() + 2600;
    renderCharacter();
  }
  renderCombat();
}

function playerAttack(kind) {
  if (!encounter || encounter.playerActionPending) return;
  const now = Date.now();
  if (kind === "skill" && now < skillReadyAt) {
    showToast("A habilidade ainda está recarregando.");
    return;
  }
  encounter.playerActionPending = true;
  let damage = 18 + (state.player.level - 1) * 3;
  if (state.player.build === "strider") damage = Math.ceil(damage * 1.35);
  if (kind === "skill") {
    damage = Math.ceil(damage * 1.8);
    skillReadyAt = now + 7000;
    elements.combatHint.textContent = `Ruptura astral! ${damage} de dano.`;
  } else {
    elements.combatHint.textContent = `Seu ataque causou ${damage} de dano.`;
  }
  encounter.hp = Math.max(0, encounter.hp - damage);
  if (encounter.hp <= 0) {
    window.setTimeout(() => finishEncounter(true), 220);
    renderCombat();
    return;
  }
  encounter.nextAttackAt = Math.min(encounter.nextAttackAt, Date.now() + 850);
  renderCombat();
  window.setTimeout(() => {
    if (!encounter) return;
    encounter.playerActionPending = false;
    renderCombat();
  }, 350);
}

function dodge() {
  if (!encounter || encounter.playerActionPending) return;
  evadeUntil = Date.now() + 900;
  elements.combatHint.textContent = "Você se prepara para esquivar do próximo golpe.";
  encounter.nextAttackAt = Math.min(encounter.nextAttackAt, Date.now() + 800);
  renderCombat();
}

function finishEncounter(victory) {
  if (!encounter) return;
  window.clearInterval(encounterTimer);
  encounterTimer = null;
  const zone = currentZone();
  if (victory) {
    const xp = zone.xp + Math.floor(Math.random() * 9);
    const gold = zone.gold + Math.floor(Math.random() * 8);
    const shards = Math.random() < 0.58 ? zone.shards : 0;
    state.player.xp += xp;
    state.player.gold += gold;
    state.player.shards += shards;
    const leveledUp = applyLevelUps();
    addActivity(`Vitória sobre ${zone.enemy}: +${xp} XP, +${gold} coroas${shards ? ` e +${shards} fragmento(s)` : ""}.`, "✦");
    elements.combatHint.textContent = `Vitória! +${xp} XP e ${gold} coroas.`;
    if (leveledUp) showToast(`Nível ${state.player.level}! Novas áreas podem estar disponíveis.`);
  } else {
    state.player.hp = Math.ceil(state.player.maxHp * 0.4);
    addActivity(`Você recuou de ${zone.name} e recuperou o fôlego.`, "↩");
    elements.combatHint.textContent = "Você recuou e recuperou parte da vitalidade.";
  }
  encounter = null;
  evadeUntil = 0;
  skillReadyAt = 0;
  saveState();
  render();
}

function applyLevelUps() {
  let leveledUp = false;
  while (state.player.xp >= xpToNextLevel()) {
    state.player.xp -= xpToNextLevel();
    state.player.level += 1;
    state.player.maxHp += 12;
    state.player.hp = state.player.maxHp;
    leveledUp = true;
  }
  return leveledUp;
}

function startExpedition(durationHours) {
  if (encounter || state.expedition) return;
  if (![1, 4, 8].includes(durationHours)) {
    showToast("Escolha uma duração válida para a expedição.");
    return;
  }
  state.expedition = {
    zoneId: currentZone().id,
    startedAt: Date.now(),
    durationHours
  };
  addActivity(`Expedição de ${durationHours}h iniciada em ${currentZone().name}.`, "⌁");
  saveState();
  render();
  showToast("Seu viajante partiu. O progresso continua neste dispositivo.");
}

function claimExpedition() {
  const expedition = state.expedition;
  if (!expedition) return;
  const zone = ZONES.find((item) => item.id === expedition.zoneId) || ZONES[0];
  const plannedMs = Math.min(expedition.durationHours * 60 * 60 * 1000, MAX_OFFLINE_MS);
  const elapsedMs = Math.max(0, Math.min(Date.now() - expedition.startedAt, plannedMs));
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  if (elapsedMinutes < 1) {
    showToast("A expedição precisa durar ao menos 1 minuto para render recompensas.");
    return;
  }
  const xp = Math.floor(elapsedMinutes * (4 + zone.xp / 17));
  const gold = Math.floor(elapsedMinutes * (3 + zone.gold / 12));
  const shards = Math.floor(elapsedMinutes / 30) * zone.shards;
  state.player.xp += xp;
  state.player.gold += gold;
  state.player.shards += shards;
  const leveledUp = applyLevelUps();
  state.expedition = null;
  addActivity(`Expedição concluída em ${zone.name}: +${xp} XP e +${gold} coroas.`, "⌁");
  saveState();
  render();
  elements.resultTitle.textContent = "Você voltou de Veyra";
  elements.resultCopy.textContent = `Após ${formatDuration(elapsedMs)} em ${zone.name}, seu viajante retorna com novas descobertas.`;
  elements.resultRewards.innerHTML = `<span>✦ ${xp} XP</span><span>◈ ${gold} coroas</span><span>✧ ${shards} fragmentos</span>`;
  elements.resultDialog.showModal();
  if (leveledUp) showToast(`Nível ${state.player.level}! Novas áreas podem estar disponíveis.`);
}

function addActivity(text, symbol = "✦") {
  state.activities.unshift({ text, symbol, time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) });
  state.activities = state.activities.slice(0, 8);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("visible"), 3000);
}

function formatDuration(milliseconds) {
  const totalMinutes = Math.floor(milliseconds / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes} min`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function resetGame() {
  if (!window.confirm("Recomeçar a aventura? Todo o progresso salvo neste dispositivo será apagado.")) return;
  window.clearInterval(encounterTimer);
  encounterTimer = null;
  encounter = null;
  state = cloneDefaultState();
  saveState();
  render();
  showToast("Uma nova aventura começa.");
}

function bindEvents() {
  elements.exploreButton.addEventListener("click", startEncounter);
  elements.attackButton.addEventListener("click", () => playerAttack("attack"));
  elements.skillButton.addEventListener("click", () => playerAttack("skill"));
  elements.dodgeButton.addEventListener("click", dodge);
  $("reset-button").addEventListener("click", resetGame);
  $("close-result").addEventListener("click", () => elements.resultDialog.close());
  document.querySelectorAll(".build-option").forEach((button) => {
    button.addEventListener("click", () => {
      if (encounter || state.expedition) {
        showToast("Finalize sua atividade atual antes de trocar o estilo.");
        return;
      }
      state.player.build = button.dataset.build;
      addActivity(`Estilo alterado para ${button.dataset.build === "sentinel" ? "Guardião" : "Errante"}.`, "◈");
      saveState();
      render();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.key === "1") playerAttack("attack");
    if (event.key === "2") playerAttack("skill");
    if (event.key === "3") dodge();
  });
}

bindEvents();
render();
window.setInterval(() => {
  if (state.expedition) renderExpedition();
}, 30000);

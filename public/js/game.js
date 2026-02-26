/**
 * Persona Village - Phaser.js 웹 시각화
 *
 * 에셋 없이 프로그래머틱 렌더링으로 마을을 표현한다.
 * WebSocket으로 시뮬레이션 상태를 실시간 수신하여 업데이트한다.
 */

// ─── 마을 레이아웃 정의 ─────────────────────────────────────

const TILE = 48;

const LAYOUT = {
  // 각 장소의 위치 (grid x, y) 와 크기 (w, h)
  residential: { x: 1, y: 1, w: 6, h: 4, color: 0x4a6741, label: "주거 지역" },
  house_1:     { x: 1.5, y: 1.5, w: 1.5, h: 1.5, color: 0x6b8c5e, label: "주택 1" },
  house_2:     { x: 3.5, y: 1.5, w: 1.5, h: 1.5, color: 0x6b8c5e, label: "주택 2" },
  house_3:     { x: 5.5, y: 1.5, w: 1.5, h: 1.5, color: 0x6b8c5e, label: "주택 3" },

  commercial:  { x: 8, y: 1, w: 6, h: 4, color: 0x8b6914, label: "상업 지역" },
  cafe:        { x: 8.5, y: 1.5, w: 2, h: 1.5, color: 0xb8860b, label: "카페" },
  grocery:     { x: 11, y: 1.5, w: 1.5, h: 1.5, color: 0xa0522d, label: "식료품점" },
  bookstore:   { x: 8.5, y: 3.5, w: 1.5, h: 1, color: 0x8b4513, label: "서점" },

  park:        { x: 1, y: 6, w: 6, h: 4, color: 0x2d5a27, label: "중앙 공원" },
  town_hall:   { x: 8, y: 6, w: 6, h: 4, color: 0x4a4a6a, label: "마을 회관" },
};

// 에이전트별 색상
const AGENT_COLORS = [0xe94560, 0x53d8fb, 0xf5a623, 0x7ed321, 0xbd10e0];

// ─── Phaser Scene ────────────────────────────────────────────

class VillageScene extends Phaser.Scene {
  constructor() {
    super({ key: "VillageScene" });
    this.agentSprites = {};
    this.agentLabels = {};
    this.agentActions = {};
    this.speechBubbles = {};
    this.locationGraphics = {};
    this.selectedAgentId = null;
    this.latestState = null;
  }

  create() {
    this.cameras.main.setBackgroundColor(0x1a1a2e);

    // 마을 배경 그리기
    this.drawVillage();

    // 장식 요소
    this.drawDecorations();

    // 카메라 설정
    const worldW = 15 * TILE;
    const worldH = 11 * TILE;
    this.cameras.main.setBounds(0, 0, worldW, worldH);
    this.cameras.main.centerOn(worldW / 2, worldH / 2);
  }

  drawVillage() {
    for (const [id, loc] of Object.entries(LAYOUT)) {
      const x = loc.x * TILE;
      const y = loc.y * TILE;
      const w = loc.w * TILE;
      const h = loc.h * TILE;

      // 배경
      const gfx = this.add.graphics();
      gfx.fillStyle(loc.color, 0.6);
      gfx.fillRoundedRect(x, y, w, h, 6);
      gfx.lineStyle(1, 0xffffff, 0.15);
      gfx.strokeRoundedRect(x, y, w, h, 6);

      // 라벨
      this.add.text(x + 6, y + 4, loc.label, {
        fontSize: "10px",
        color: "#ffffff",
        fontFamily: "sans-serif",
      }).setAlpha(0.7);

      this.locationGraphics[id] = { x, y, w, h };
    }

    // 도로 (지역 사이)
    const roadGfx = this.add.graphics();
    roadGfx.fillStyle(0x333355, 0.4);
    // 가로 도로
    roadGfx.fillRect(1 * TILE, 5 * TILE, 13 * TILE, 1 * TILE);
    // 세로 도로
    roadGfx.fillRect(7 * TILE, 1 * TILE, 1 * TILE, 9 * TILE);
  }

  drawDecorations() {
    const gfx = this.add.graphics();

    // 공원 분수대
    const parkInfo = LAYOUT.park;
    const fx = (parkInfo.x + parkInfo.w / 2) * TILE;
    const fy = (parkInfo.y + parkInfo.h / 2) * TILE;
    gfx.fillStyle(0x4488cc, 0.6);
    gfx.fillCircle(fx, fy, 12);
    gfx.lineStyle(1, 0x66aadd, 0.8);
    gfx.strokeCircle(fx, fy, 16);
    this.add.text(fx - 14, fy + 18, "분수대", {
      fontSize: "8px", color: "#6688aa",
    });

    // 공원 벤치들
    gfx.fillStyle(0x8B4513, 0.5);
    gfx.fillRect((parkInfo.x + 0.5) * TILE, (parkInfo.y + 2.5) * TILE, 20, 8);
    gfx.fillRect((parkInfo.x + 4) * TILE, (parkInfo.y + 2.5) * TILE, 20, 8);

    // 카페 커피 아이콘
    const cafeInfo = LAYOUT.cafe;
    this.add.text(
      (cafeInfo.x + cafeInfo.w - 0.4) * TILE,
      (cafeInfo.y + 0.2) * TILE,
      "☕", { fontSize: "14px" }
    );
  }

  /**
   * 에이전트 위치 업데이트
   */
  updateAgents(agents) {
    if (!agents) return;

    const agentArray = typeof agents === "object" && !Array.isArray(agents)
      ? Object.values(agents)
      : agents;

    const agentIds = new Set();

    agentArray.forEach((agent, idx) => {
      const id = agent.id;
      agentIds.add(id);

      const pos = this.getAgentPosition(agent.location, id);
      const color = AGENT_COLORS[idx % AGENT_COLORS.length];

      if (!this.agentSprites[id]) {
        // 새 에이전트 생성
        const gfx = this.add.graphics();
        gfx.fillStyle(color, 1);
        gfx.fillCircle(0, 0, 8);
        gfx.lineStyle(2, 0xffffff, 0.8);
        gfx.strokeCircle(0, 0, 8);
        gfx.setPosition(pos.x, pos.y);
        gfx.setInteractive(
          new Phaser.Geom.Circle(0, 0, 12),
          Phaser.Geom.Circle.Contains
        );
        gfx.on("pointerdown", () => this.selectAgent(id));
        this.agentSprites[id] = gfx;

        // 이름 라벨
        const label = this.add.text(pos.x, pos.y + 12, agent.name || "", {
          fontSize: "9px",
          color: "#ffffff",
          fontFamily: "sans-serif",
          align: "center",
        }).setOrigin(0.5, 0);
        this.agentLabels[id] = label;

        // 행동 텍스트
        const actionText = this.add.text(pos.x, pos.y - 16, "", {
          fontSize: "8px",
          color: "#53d8fb",
          fontFamily: "sans-serif",
          align: "center",
        }).setOrigin(0.5, 1).setAlpha(0);
        this.agentActions[id] = actionText;
      } else {
        // 이동 애니메이션
        const sprite = this.agentSprites[id];
        this.tweens.add({
          targets: [sprite],
          x: pos.x,
          y: pos.y,
          duration: 400,
          ease: "Sine.easeInOut",
        });

        const label = this.agentLabels[id];
        this.tweens.add({
          targets: [label],
          x: pos.x,
          y: pos.y + 12,
          duration: 400,
          ease: "Sine.easeInOut",
        });

        const actionText = this.agentActions[id];
        this.tweens.add({
          targets: [actionText],
          x: pos.x,
          y: pos.y - 16,
          duration: 400,
          ease: "Sine.easeInOut",
        });
      }

      // 행동 표시
      if (agent.action) {
        const actionText = this.agentActions[id];
        const shortAction = agent.action.length > 15
          ? agent.action.slice(0, 15) + "..."
          : agent.action;
        actionText.setText(shortAction);
        actionText.setAlpha(1);
        this.tweens.add({
          targets: actionText,
          alpha: 0,
          delay: 2000,
          duration: 1000,
        });
      }

      // 선택된 에이전트 하이라이트
      if (id === this.selectedAgentId) {
        const sprite = this.agentSprites[id];
        if (!sprite._highlight) {
          const ring = this.add.graphics();
          ring.lineStyle(2, 0xe94560, 0.8);
          ring.strokeCircle(0, 0, 14);
          sprite._highlight = ring;
        }
        sprite._highlight.setPosition(sprite.x, sprite.y);
      }
    });
  }

  getAgentPosition(locationId, agentId) {
    const loc = this.locationGraphics[locationId];
    if (!loc) {
      // 알 수 없는 위치 → 중앙
      return { x: 7.5 * TILE, y: 5.5 * TILE };
    }

    // 같은 장소에 여러 에이전트가 있으면 겹치지 않게 오프셋
    const hash = simpleHash(agentId);
    const offsetX = ((hash % 5) - 2) * 12;
    const offsetY = (((hash >> 3) % 5) - 2) * 10;

    return {
      x: loc.x + loc.w / 2 + offsetX,
      y: loc.y + loc.h / 2 + offsetY,
    };
  }

  selectAgent(agentId) {
    this.selectedAgentId = agentId;
    // WebSocket으로 상세 정보 요청
    if (window._ws && window._ws.readyState === WebSocket.OPEN) {
      window._ws.send(JSON.stringify({ type: "select_agent", agentId }));
    }
    updateSidebar(this.latestState, agentId);
  }
}

function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

// ─── Phaser 게임 인스턴스 ────────────────────────────────────

const container = document.getElementById("game-container");
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game-container",
  width: container.clientWidth,
  height: container.clientHeight,
  backgroundColor: "#1a1a2e",
  scene: [VillageScene],
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
});

// ─── WebSocket 연결 ──────────────────────────────────────────

function connectWebSocket() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${protocol}//${location.host}`);
  window._ws = ws;

  const statusBar = document.querySelector("#status-bar span");

  ws.onopen = () => {
    statusBar.className = "connected";
    statusBar.textContent = "연결됨";
  };

  ws.onclose = () => {
    statusBar.className = "disconnected";
    statusBar.textContent = "연결 끊김 - 재연결 중...";
    setTimeout(connectWebSocket, 2000);
  };

  ws.onerror = () => {
    statusBar.className = "disconnected";
    statusBar.textContent = "연결 오류";
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      handleMessage(msg);
    } catch { /* ignore */ }
  };
}

function handleMessage(msg) {
  if (msg.type === "simulation_update") {
    const state = msg.payload;
    const scene = game.scene.getScene("VillageScene");
    if (scene) {
      scene.latestState = state;
      scene.updateAgents(state.agents);
    }
    updateTickInfo(state);
    updateSidebar(state, scene?.selectedAgentId);
  }

  if (msg.type === "agent_detail") {
    showAgentDetail(msg.payload);
  }
}

// ─── UI 업데이트 ─────────────────────────────────────────────

function updateTickInfo(state) {
  const el = document.getElementById("tick-info");
  if (!state) return;

  const time = state.time;
  let dateStr = "";
  if (time?.currentDateTime) {
    dateStr = new Date(time.currentDateTime).toLocaleString("ko-KR");
  }

  el.innerHTML = `
    Tick: <span>${state.tick ?? "?"}</span> |
    시간: <span>${dateStr}</span> |
    에이전트: <span>${state.agentCount ?? "?"}</span>명
  `;
}

function updateSidebar(state, selectedId) {
  const list = document.getElementById("agent-list");
  if (!state?.agents) return;

  const agents = typeof state.agents === "object" && !Array.isArray(state.agents)
    ? Object.values(state.agents)
    : state.agents;

  list.innerHTML = agents.map((agent, idx) => {
    const isSelected = agent.id === selectedId;
    const color = AGENT_COLORS[idx % AGENT_COLORS.length];
    const colorHex = "#" + color.toString(16).padStart(6, "0");

    return `
      <div class="agent-card ${isSelected ? "selected" : ""}"
           onclick="selectAgentFromSidebar('${agent.id}')">
        <div class="agent-name" style="color:${colorHex}">${agent.name || agent.id}</div>
        <div class="agent-occupation">${agent.occupation || ""}</div>
        <div class="agent-location">📍 ${agent.location || "?"}</div>
        <div class="agent-action">${agent.action || ""}</div>
      </div>
    `;
  }).join("");
}

function selectAgentFromSidebar(agentId) {
  const scene = game.scene.getScene("VillageScene");
  if (scene) scene.selectAgent(agentId);
}

function showAgentDetail(detail) {
  const panel = document.getElementById("detail-panel");
  const title = document.getElementById("detail-title");
  const content = document.getElementById("detail-content");

  panel.classList.add("visible");
  title.textContent = detail.name || detail.agentId || "에이전트 상세";

  if (detail.recentMemories && detail.recentMemories.length > 0) {
    content.innerHTML = detail.recentMemories.map((m) => `
      <div class="memory-item">
        <span class="memory-type ${m.type}">${m.type}</span>
        ${m.content}
      </div>
    `).join("");
  } else {
    content.innerHTML = "<p>기억 데이터 없음</p>";
  }
}

// 전역 함수 노출
window.selectAgentFromSidebar = selectAgentFromSidebar;

// WebSocket 연결 시작
connectWebSocket();

/**
 * World State - 마을 월드 상태 관리
 *
 * 마을의 공간 그래프(건물, 도로, 방 단위)와 환경 변수를 관리한다.
 * 각 구역은 온도, 소음, 현재 점유자 등의 상태를 유지한다.
 */

import type {
  WorldState,
  Location,
  LocationType,
  WorldObject,
  EnvironmentState,
  AgentState,
  WorldEvent,
  SimulationTime,
} from "../types/index.js";

export class World {
  private state: WorldState;

  constructor() {
    this.state = {
      time: {
        tick: 0,
        minutesPerTick: 10,
        currentDateTime: new Date("2026-03-01T06:00:00"),
      },
      locations: new Map(),
      agents: new Map(),
      globalEvents: [],
    };
  }

  /**
   * 기본 마을 지도 초기화
   */
  initializeDefaultMap(): void {
    // 마을 루트
    this.addLocation({
      id: "village",
      name: "페르소나 마을",
      type: "town",
      description: "다양한 페르소나들이 살아가는 작은 마을",
      children: ["residential", "commercial", "park", "town_hall"],
      adjacentLocations: [],
      occupants: [],
      objects: [],
      environment: {},
    });

    // 주거 지역
    this.addLocation({
      id: "residential",
      name: "주거 지역",
      type: "district",
      description: "마을 주민들이 거주하는 조용한 지역",
      parentId: "village",
      children: ["house_1", "house_2", "house_3", "apartment_1"],
      adjacentLocations: ["commercial", "park"],
      occupants: [],
      objects: [],
      environment: { noise: 20 },
    });

    // 상업 지역
    this.addLocation({
      id: "commercial",
      name: "상업 지역",
      type: "district",
      description: "상점과 카페가 모여있는 번화한 지역",
      parentId: "village",
      children: ["cafe", "grocery", "bookstore", "office_building"],
      adjacentLocations: ["residential", "town_hall"],
      occupants: [],
      objects: [],
      environment: { noise: 60 },
    });

    // 공원
    this.addLocation({
      id: "park",
      name: "중앙 공원",
      type: "outdoor",
      description: "마을 중심의 넓은 녹지 공간. 벤치와 분수대가 있다.",
      parentId: "village",
      children: [],
      adjacentLocations: ["residential", "town_hall"],
      occupants: [],
      objects: [
        {
          id: "fountain",
          name: "분수대",
          description: "마을 중앙의 아름다운 분수대",
          state: { running: true },
          interactable: true,
        },
        {
          id: "bench_1",
          name: "벤치",
          description: "공원 벤치",
          state: { occupied: false },
          interactable: true,
        },
        {
          id: "notice_board",
          name: "마을 게시판",
          description: "각종 공고와 소식이 게시되는 게시판",
          state: { notices: [] },
          interactable: true,
        },
      ],
      environment: { noise: 30, temperature: 22 },
    });

    // 타운홀
    this.addLocation({
      id: "town_hall",
      name: "마을 회관",
      type: "building",
      description: "마을 회의와 행사가 열리는 공공 건물",
      parentId: "village",
      children: ["meeting_room", "library"],
      adjacentLocations: ["commercial", "park"],
      occupants: [],
      objects: [],
      environment: { noise: 20 },
    });

    // 카페
    this.addLocation({
      id: "cafe",
      name: "마을 카페",
      type: "building",
      description: "주민들이 모여 이야기를 나누는 따뜻한 카페",
      parentId: "commercial",
      children: [],
      adjacentLocations: ["grocery", "bookstore"],
      occupants: [],
      objects: [
        {
          id: "coffee_machine",
          name: "커피 머신",
          description: "다양한 커피를 만들 수 있는 머신",
          state: { available: true },
          interactable: true,
        },
      ],
      environment: { noise: 40, temperature: 24 },
    });

    // 주택들
    for (let i = 1; i <= 3; i++) {
      this.addLocation({
        id: `house_${i}`,
        name: `주택 ${i}`,
        type: "building",
        description: `주거 지역의 ${i}번째 주택`,
        parentId: "residential",
        children: [`house_${i}_living`, `house_${i}_bedroom`],
        adjacentLocations: [
          "residential",
          ...(i < 3 ? [`house_${i + 1}`] : []),
          ...(i > 1 ? [`house_${i - 1}`] : []),
        ],
        occupants: [],
        objects: [],
        environment: { noise: 10, temperature: 23 },
      });
    }
  }

  addLocation(location: Location): void {
    this.state.locations.set(location.id, location);
  }

  getLocation(id: string): Location | undefined {
    return this.state.locations.get(id);
  }

  getAllLocations(): Location[] {
    return Array.from(this.state.locations.values());
  }

  /**
   * 에이전트를 특정 위치로 이동
   */
  moveAgent(agentId: string, fromLocationId: string, toLocationId: string): boolean {
    const from = this.state.locations.get(fromLocationId);
    const to = this.state.locations.get(toLocationId);

    if (!from || !to) return false;

    // 인접한 장소인지 확인
    const isAdjacent =
      from.adjacentLocations.includes(toLocationId) ||
      from.children.includes(toLocationId) ||
      from.parentId === toLocationId;

    if (!isAdjacent) return false;

    from.occupants = from.occupants.filter((id) => id !== agentId);
    if (!to.occupants.includes(agentId)) {
      to.occupants.push(agentId);
    }

    return true;
  }

  /**
   * 특정 위치에 있는 에이전트 목록
   */
  getAgentsAtLocation(locationId: string): string[] {
    const location = this.state.locations.get(locationId);
    return location?.occupants ?? [];
  }

  /**
   * 에이전트의 주변 관찰 정보 생성
   */
  getObservationsFor(agentId: string, locationId: string): string[] {
    const location = this.state.locations.get(locationId);
    if (!location) return [];

    const observations: string[] = [];
    observations.push(`${location.name}에 있다. ${location.description}`);

    // 다른 에이전트
    const otherAgents = location.occupants.filter((id) => id !== agentId);
    if (otherAgents.length > 0) {
      const agentNames = otherAgents
        .map((id) => this.state.agents.get(id)?.persona.name ?? id)
        .join(", ");
      observations.push(`${agentNames}이(가) 같은 장소에 있다.`);
    }

    // 물건
    for (const obj of location.objects) {
      observations.push(`${obj.name}이(가) 보인다: ${obj.description}`);
    }

    // 환경
    if (location.environment.noise !== undefined && location.environment.noise > 50) {
      observations.push("주변이 시끄럽다.");
    }

    return observations;
  }

  /**
   * 월드 이벤트 발생
   */
  emitEvent(event: Omit<WorldEvent, "id" | "timestamp">): WorldEvent {
    const worldEvent: WorldEvent = {
      ...event,
      id: `event-${this.state.time.tick}-${this.state.globalEvents.length}`,
      timestamp: this.state.time.tick,
    };
    this.state.globalEvents.push(worldEvent);
    return worldEvent;
  }

  /**
   * 시뮬레이션 시간 전진
   */
  advanceTick(): SimulationTime {
    this.state.time.tick++;
    const newTime = new Date(this.state.time.currentDateTime);
    newTime.setMinutes(
      newTime.getMinutes() + this.state.time.minutesPerTick,
    );
    this.state.time.currentDateTime = newTime;

    // 시간대에 따른 환경 업데이트
    const hour = newTime.getHours();
    const timeOfDay =
      hour < 6 ? "night" :
      hour < 12 ? "morning" :
      hour < 18 ? "afternoon" :
      hour < 22 ? "evening" : "night";

    for (const location of this.state.locations.values()) {
      location.environment.timeOfDay = timeOfDay;
    }

    return { ...this.state.time };
  }

  getTime(): SimulationTime {
    return { ...this.state.time };
  }

  getState(): WorldState {
    return this.state;
  }

  registerAgent(agent: AgentState): void {
    this.state.agents.set(agent.id, agent);
    // 초기 위치에 배치
    const location = this.state.locations.get(agent.currentLocation);
    if (location && !location.occupants.includes(agent.id)) {
      location.occupants.push(agent.id);
    }
  }

  /**
   * 월드 상태를 JSON으로 직렬화 (웹 시각화 전송용)
   */
  toJSON(): Record<string, unknown> {
    return {
      time: this.state.time,
      locations: Object.fromEntries(this.state.locations),
      agents: Object.fromEntries(
        Array.from(this.state.agents.entries()).map(([id, agent]) => [
          id,
          {
            id: agent.id,
            name: agent.persona.name,
            location: agent.currentLocation,
            action: agent.currentAction,
            status: agent.status,
          },
        ]),
      ),
      recentEvents: this.state.globalEvents.slice(-20),
    };
  }
}

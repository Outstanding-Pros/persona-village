/**
 * Mock Provider - 룰 기반 테스트용 LLM
 *
 * API 호출 없이 시뮬레이션 프레임워크를 테스트한다.
 * 프롬프트 패턴을 감지하여 적절한 JSON 응답을 생성한다.
 */

import type { LLMProvider, ChatMessage, ChatOptions } from "./provider.js";

const LOCATIONS = [
  "cafe", "park", "residential", "town_hall", "commercial",
  "house_1", "house_2", "house_3", "grocery", "bookstore",
];

const ACTION_TYPES = ["move", "speak", "interact", "observe", "think"] as const;

const MOCK_DIALOGUES = [
  "안녕하세요, 좋은 아침이네요!",
  "오늘 날씨가 참 좋죠?",
  "요즘 어떻게 지내세요?",
  "카페에 새로운 메뉴가 나왔어요.",
  "마을 회의에서 좋은 이야기가 많았어요.",
  "공원 산책하기 딱 좋은 날이에요.",
  "농장에서 수확한 채소 좀 나눠드릴까요?",
  "주말에 마을 행사가 있다고 하던데요.",
];

const MOCK_ACTIVITIES = [
  { description: "기상 및 아침 준비", start_hour: 6, end_hour: 7, location: "home" },
  { description: "아침 식사", start_hour: 7, end_hour: 8, location: "home" },
  { description: "오전 업무/활동", start_hour: 8, end_hour: 10, location: "cafe" },
  { description: "카페에서 이웃과 대화", start_hour: 10, end_hour: 11, location: "cafe" },
  { description: "공원 산책", start_hour: 11, end_hour: 12, location: "park" },
  { description: "점심 식사", start_hour: 12, end_hour: 13, location: "cafe" },
  { description: "오후 업무/활동", start_hour: 13, end_hour: 16, location: "commercial" },
  { description: "마을 회관 방문", start_hour: 16, end_hour: 17, location: "town_hall" },
  { description: "저녁 식사 준비", start_hour: 17, end_hour: 18, location: "home" },
  { description: "저녁 여가 시간", start_hour: 19, end_hour: 21, location: "park" },
  { description: "취침 준비", start_hour: 21, end_hour: 22, location: "home" },
];

export class MockProvider implements LLMProvider {
  private rng: () => number;

  constructor(seed?: number) {
    // 간단한 시드 기반 난수 생성 (재현 가능한 테스트용)
    let state = seed ?? Date.now();
    this.rng = () => {
      state = (state * 1664525 + 1013904223) & 0x7fffffff;
      return state / 0x7fffffff;
    };
  }

  async chat(messages: ChatMessage[], _options?: ChatOptions): Promise<string> {
    const prompt = messages.map((m) => m.content).join("\n");

    // 프롬프트 패턴 감지
    if (prompt.includes("daily plan") || prompt.includes("daily schedule") || prompt.includes("Generate a realistic daily schedule")) {
      return this.generateDailyPlan(prompt);
    }

    if (prompt.includes("What do you do next?") || prompt.includes("Choose ONE action")) {
      return this.generateAction(prompt);
    }

    if (prompt.includes("high-level reflections") || prompt.includes("abstract insight")) {
      return this.generateReflections(prompt);
    }

    if (prompt.includes("Should this person change their current plan")) {
      return this.generateReplanResponse();
    }

    if (prompt.includes("Break down this activity")) {
      return this.generateDecomposition(prompt);
    }

    if (prompt.includes("What do you say?") || prompt.includes("talking to")) {
      return this.generateDialogue();
    }

    if (prompt.includes("reflection") && prompt.includes("questions")) {
      return this.generateReflectionQuestions();
    }

    if (prompt.includes("interview") && prompt.includes("persona")) {
      return this.generatePersonaFromInterview();
    }

    // 기본 응답
    return this.generateAction(prompt);
  }

  private generateDailyPlan(prompt: string): string {
    // 페르소나별 활동 다양화
    const activities = MOCK_ACTIVITIES.map((a) => ({ ...a }));

    // 직업에 따라 일부 활동 변경
    if (prompt.includes("카페 사장")) {
      activities[2] = { description: "카페 오픈 준비 및 운영", start_hour: 8, end_hour: 12, location: "cafe" };
      activities[5] = { description: "카페 오후 운영", start_hour: 13, end_hour: 17, location: "cafe" };
    } else if (prompt.includes("농부")) {
      activities[2] = { description: "농장 작물 관리", start_hour: 7, end_hour: 11, location: "park" };
      activities[5] = { description: "수확 및 정리", start_hour: 13, end_hour: 16, location: "park" };
    } else if (prompt.includes("이장")) {
      activities[2] = { description: "마을 행정 업무", start_hour: 9, end_hour: 12, location: "town_hall" };
      activities[5] = { description: "주민 상담", start_hour: 14, end_hour: 16, location: "town_hall" };
    } else if (prompt.includes("디자이너")) {
      activities[2] = { description: "디자인 작업 (원격근무)", start_hour: 9, end_hour: 12, location: "house_1" };
      activities[5] = { description: "포트폴리오 작업", start_hour: 14, end_hour: 17, location: "cafe" };
    } else if (prompt.includes("데이터 과학자")) {
      activities[2] = { description: "데이터 분석 업무 (원격근무)", start_hour: 9, end_hour: 12, location: "house_2" };
      activities[5] = { description: "마을 데이터 프로젝트", start_hour: 14, end_hour: 16, location: "town_hall" };
    }

    return JSON.stringify(activities);
  }

  private generateAction(prompt: string): string {
    const r = this.rng();

    // 근처에 다른 에이전트가 있으면 대화 확률 높임
    const hasNearbyAgent = prompt.includes("같은 장소에 있다");

    if (hasNearbyAgent && r < 0.4) {
      return JSON.stringify({
        type: "speak",
        description: this.pick(MOCK_DIALOGUES),
        target: null,
      });
    }

    if (r < 0.25) {
      return JSON.stringify({
        type: "move",
        description: `${this.pick(LOCATIONS)}(으)로 이동한다.`,
        target: this.pick(LOCATIONS),
      });
    }

    if (r < 0.5) {
      return JSON.stringify({
        type: "observe",
        description: "주변을 둘러보며 마을의 분위기를 살핀다.",
      });
    }

    if (r < 0.7) {
      return JSON.stringify({
        type: "think",
        description: "오늘 할 일에 대해 생각한다.",
      });
    }

    return JSON.stringify({
      type: "interact",
      description: "근처 물건을 살펴본다.",
    });
  }

  private generateReflections(prompt: string): string {
    const reflections = [
      {
        insight: "마을 사람들과의 교류가 일상에 활력을 준다는 것을 느낀다.",
        source_memory_ids: [],
      },
      {
        insight: "자신의 직업에 대한 보람과 때로는 피로감이 공존한다.",
        source_memory_ids: [],
      },
      {
        insight: "마을의 변화에 적응하면서도 기존의 가치를 지키고 싶다.",
        source_memory_ids: [],
      },
    ];
    return JSON.stringify(reflections);
  }

  private generateReplanResponse(): string {
    // 대부분 재계획 불필요
    if (this.rng() < 0.8) {
      return JSON.stringify({ should_replan: false });
    }
    return JSON.stringify({
      should_replan: true,
      new_plan: {
        description: "예상치 못한 상황에 대응한다.",
        duration_minutes: 30,
        location: this.pick(LOCATIONS),
      },
    });
  }

  private generateDecomposition(prompt: string): string {
    return JSON.stringify([
      { description: "활동 준비", duration_minutes: 10 },
      { description: "본 활동 진행", duration_minutes: 30 },
      { description: "마무리 및 정리", duration_minutes: 10 },
    ]);
  }

  private generateDialogue(): string {
    return this.pick(MOCK_DIALOGUES);
  }

  private generateReflectionQuestions(): string {
    return JSON.stringify([
      "이 사람이 가장 중요하게 여기는 가치는 무엇인가?",
      "일상에서 반복되는 행동 패턴은 무엇인가?",
      "다른 마을 주민들과의 관계에서 어떤 역할을 하는가?",
    ]);
  }

  private generatePersonaFromInterview(): string {
    return JSON.stringify({
      name: "테스트 주민",
      age: 35,
      traits: ["친절한", "호기심 많은"],
      occupation: "마을 주민",
      description: "마을에서 평화롭게 살아가는 주민이다.",
      core_memories: ["마을에 처음 왔을 때의 설렘을 기억한다."],
      values: ["평화", "커뮤니티"],
      economic_status: {
        income: 30000,
        savings: 10000,
        occupation: "마을 주민",
        employment_status: "employed",
      },
    });
  }

  private pick<T>(arr: T[]): T {
    return arr[Math.floor(this.rng() * arr.length)];
  }
}

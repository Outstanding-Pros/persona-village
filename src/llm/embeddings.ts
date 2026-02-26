/**
 * Local Embeddings - 로컬 텍스트 임베딩
 *
 * 외부 API 없이 문자 n-gram 해싱으로 텍스트 벡터를 생성한다.
 * 한국어/영어 모두 지원. 의미적 유사도보다는 어휘적 유사도에 가깝지만,
 * 기억 검색에서 "카페"를 질의하면 카페 관련 기억이 상위에 오는 수준은 보장한다.
 *
 * 알고리즘:
 * 1. 텍스트에서 문자 바이그램 + 트라이그램 추출
 * 2. 각 n-gram을 고정 차원(128)에 해싱
 * 3. TF 가중치 적용 후 L2 정규화
 */

const EMBEDDING_DIM = 128;

/**
 * 텍스트를 고정 크기 벡터로 변환
 */
export function embed(text: string): number[] {
  const normalized = normalizeText(text);
  const ngrams = extractNgrams(normalized, 2, 3);

  const vec = new Float64Array(EMBEDDING_DIM);

  for (const ngram of ngrams) {
    const h = hash(ngram);
    // 이중 해싱: 위치와 부호를 별도로 결정하여 차원 충돌 시 상쇄 효과
    const idx = ((h >>> 0) % EMBEDDING_DIM);
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  // L2 정규화
  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);

  const result = new Array<number>(EMBEDDING_DIM);
  if (norm === 0) {
    result.fill(0);
  } else {
    for (let i = 0; i < EMBEDDING_DIM; i++) {
      result[i] = vec[i] / norm;
    }
  }

  return result;
}

/**
 * 텍스트 정규화: 소문자화, 불필요한 공백/특수문자 제거
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")  // 문자/숫자/공백만 유지 (유니코드)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 문자 n-gram 추출 (바이그램 + 트라이그램)
 *
 * "카페에서" → bigrams: ["카페", "페에", "에서"]
 *            trigrams: ["카페에", "페에서"]
 *
 * 단어 경계도 n-gram에 포함하여 단어 단위 매칭도 부분적으로 지원:
 * " 카페" (단어 시작), "카페 " (단어 끝)
 */
function extractNgrams(text: string, ...sizes: number[]): string[] {
  const ngrams: string[] = [];
  // 단어 경계 마커 추가
  const padded = ` ${text} `;

  for (const n of sizes) {
    for (let i = 0; i <= padded.length - n; i++) {
      const gram = padded.slice(i, i + n);
      // 공백만으로 이뤄진 n-gram 스킵
      if (gram.trim().length > 0) {
        ngrams.push(gram);
      }
    }
  }

  return ngrams;
}

/**
 * FNV-1a 해시 (문자열 → 32bit 정수)
 * 빠르고 분포가 균일하다.
 */
function hash(str: string): number {
  let h = 0x811c9dc5; // FNV offset basis
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193); // FNV prime
  }
  return h;
}

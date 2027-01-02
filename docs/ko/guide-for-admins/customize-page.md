---
title: 페이지 커스터마이징
editUrl: true
head: []
template: doc
sidebar:
  order: 3
  hidden: false
  attrs: {}
pagefind: true
draft: false
---

import { Tabs, TabItem } from '@astrojs/starlight/components';

modernGraphTool 페이지의 초기 표시 내용과 디자인 테마 등을 운영자의 필요에 맞게 자유롭게 바꿀 수 있습니다.

주로 `index.html`, `theme.css`, `config.js` 세 파일을 편집합니다. 단순한 것부터 복잡한 것 순서로 정리되어 있습니다.

:::note[파일 위치]

- **사전 빌드 릴리스 사용자** — 압축을 푼 릴리스 폴더의 루트에 이 파일들이 있습니다.
- **소스 빌드 사용자** — 기본 설정과 데이터 파일은 `defaults/` 폴더에 있고, HTML 진입점은 `src/app.html`입니다. 빌드(`npm run build`) 후 모든 결과물은 `dist/`로 출력됩니다.
  :::

## 페이지 메타데이터 변경 (`index.html`) \{#changing-page-metadata-indexhtml\}

`index.html` 파일은 modernGraphTool의 기본 HTML 구조와 메타데이터를 정의합니다. 페이지 제목, 설명, 미리보기 이미지, 파비콘 등 브라우저와 소셜 미디어 스크래퍼가 읽는 `<head>` 필드가 모두 여기에 들어 있습니다.

:::note[파일 위치]

- **사전 빌드 릴리스** — 릴리스 폴더의 `index.html`을 직접 편집합니다.
- **소스 빌드 사용자** — SvelteKit 템플릿인 `src/app.html`을 편집합니다. 빌드 결과인 `dist/index.html`은 이 템플릿에서 생성됩니다.
  :::

:::caution[주의]
HTML 파일은 HTML 문법을 따릅니다. 수정한 뒤에는 문법 오류가 없는지 반드시 확인하세요.
:::

### `TITLE`

```html
<title>modernGraphTool</title>
<meta name="title" content="modernGraphTool" />
<meta property="og:title" content="modernGraphTool" />
```

페이지 제목을 설정합니다.

### `DESCRIPTION`

```html
<meta
	name="description"
	content="View and compare frequency response graphs for earphones/headphones."
/>
<meta
	property="og:description"
	content="View and compare frequency response graphs for earphones/headphones."
/>
```

페이지 설명을 설정합니다.

### `KEYWORDS`

페이지 키워드를 설정합니다 (검색 엔진 최적화에 사용).

```html
<meta
	name="keywords"
	content="earphone,headphone,IEM,frequency response,graph,comparison,measurement,FR"
/>
```

### `URL` / `LINK`

페이지 URL과 링크를 설정합니다.

```html
<meta property="og:url" content="/?" /> <link rel="canonical" href="/?" />
```

### `IMAGE`

페이지 미리보기 이미지를 설정합니다.

```html
<meta property="og:image" content="/preview.png" />
```

:::tip[팁]
modernGraphTool에서 사용할 이미지는 어느 경로에 있어도 되지만, `assets/images` 폴더에 두는 것을 권장합니다.
:::

### `FAVICON`

페이지 파비콘 (탭 아이콘)을 설정합니다.

```html
<link rel="icon" type="image/png" sizes="32x32" href="/favicon.png" />
```

:::tip[팁]
modernGraphTool에서 사용할 이미지는 어느 경로에 있어도 되지만, `assets/images` 폴더에 두는 것을 권장합니다.
:::

## 페이지 스타일 커스터마이징 (`theme.css`) \{#customizing-page-styles-themecss\}

`theme.css` 파일은 modernGraphTool의 시각 테마를 구동하는 CSS 커스텀 속성(변수)을 담고 있습니다. D3.js 주파수 응답 그래프와 주변 UI 크롬에 모두 적용되며, 모든 변수는 라이트와 다크 모드 사이에서 자동으로 전환됩니다.

:::tip[시각적으로 테마 만들기]
docs 사이트에는 실시간 **[Theme Generator](/theme-generator)**가 함께 들어 있습니다. 색상을 골라 그래프와 UI를 라이트·다크 모드로 미리 보면서 바로 쓸 수 있는 `theme.css` 파일을 내려받을 수 있습니다. 아래 CSS 변수를 직접 편집하기 부담스럽다면 이 도구를 권장합니다.
:::

:::tip[배치 위치]
`theme.css` 파일은 배포 루트의 `index.html`과 같은 위치에 두어야 합니다.
:::

### 그래프 변수

다음 변수들은 Tailwind 클래스를 적용할 수 없는 SVG 렌더링을 담당합니다.

```css
:root {
	--color-graph-bg: transparent; /* Graph background */
	--color-graph-watermark-opacity: 0.08; /* Watermark opacity */
	--color-graph-grid-major: rgba(0, 0, 0, 0.15); /* Major grid lines */
	--color-graph-grid-minor: rgba(0, 0, 0, 0.06); /* Minor grid lines */
	--color-graph-axis-label: rgba(0, 0, 0, 0.7); /* Axis labels (Hz, dB) */
	--color-graph-grid-text: rgba(0, 0, 0, 0.58); /* Grid value labels */
	--color-graph-baseline: rgba(0, 0, 0, 0.25); /* Baseline indicator */
	--color-graph-compare: rgba(0, 0, 0, 0.55); /* History & Compare A/B ghost trace */
	--color-graph-label: var(--color-base-content); /* Legend and readout names */
	--color-graph-label-muted: color-mix(in oklab, var(--color-base-content) 80%, transparent); /* Their captions and key lines */
}

.dark {
	--color-graph-grid-major: rgba(255, 255, 255, 0.15);
	--color-graph-grid-minor: rgba(255, 255, 255, 0.06);
	--color-graph-axis-label: rgba(255, 255, 255, 0.72);
	--color-graph-grid-text: rgba(255, 255, 255, 0.6);
	--color-graph-baseline: rgba(255, 255, 255, 0.25);
	--color-graph-compare: rgba(255, 255, 255, 0.55);
}
```

범례와 포인터 값 표시의 글자는 곡선 색이 아니라 `--color-graph-label`과 `--color-graph-label-muted`를 사용하므로, 옅은 색 곡선도 이름은 잘 읽힙니다. 두 변수는 모든 모드에서 `--color-base-content`를 따르기 때문에 `.dark` 값이 없습니다. 다크 테마에 다른 색을 주려면 `.dark`에 값을 지정하세요. 이 변수가 없는 `theme.css`에서도 같은 값을 사용합니다.

범례의 알약 모양 칸은 `--color-base-100` 위에 곡선 색을 옅게 입혀 그립니다. 색을 얼마나 섞을지는 채움의 경우 `--color-graph-pill-tint`(`10%`, `.dark`에서는 `18%`), 테두리의 경우 `--color-graph-pill-border`(`62%`, `.dark`에서는 `55%`)로 정합니다. 두 변수는 `theme.css`에 들어 있지 않으며, 값을 바꾸려면 `theme.css`에 추가하세요.

[uniPEQ 연결](../features/unipeq-link.mdx)의 QR 코드에는 변수가 두 개 더 있습니다. 일부러 `.dark` 값을 두지 않았습니다. 반전된 QR 코드를 모든 카메라 앱이 읽지는 못하므로, 두 모드 모두에서 밝은 바탕에 어두운 코드로 유지합니다. 이 변수가 없는 `theme.css`에서는 기본 콘텐츠 색과 배경색을 사용합니다.

```css
:root {
	--color-qr-dark: oklch(20% 0.042 265.755); /* QR code modules */
	--color-qr-light: oklch(100% 0 0); /* QR code background */
}
```

대화 상자, 모바일 메뉴, 안내 투어 뒤에 깔리는 어두운 막에도 전용 변수가 있습니다. 투명도는 값 자체에 들어 있으므로 값에서 직접 조절하세요. 이 변수가 없는 `theme.css`에서는 40% 검정을 사용합니다.

```css
:root {
	--color-scrim: oklch(0% 0 0 / 40%); /* 대화 상자, 메뉴, 투어 뒤의 막 */
}

.dark {
	--color-scrim: oklch(0% 0 0 / 40%);
}
```

기기 목록의 순위 별표에도 전용 색이 있습니다. `--color-warning`은 밝은 배경 위의 글자로 읽기에는 너무 밝기 때문입니다. 기본 배경색 대비 4.5:1 이상을 유지하세요. 이 변수가 없는 `theme.css`에서는 기본 호박색을 사용합니다.

```css
:root {
	--color-rating: oklch(53% 0.11 75); /* 기기 목록의 순위 별표 */
}

.dark {
	--color-rating: oklch(82% 0.165 84.429);
}
```

### 기본 UI 변수

배경, 텍스트, 버튼, 액센트 같은 UI 크롬은 DaisyUI 스타일의 기본 팔레트로 구동됩니다. 모든 변수는 라이트(`:root`)와 다크(`.dark`) 값을 함께 가집니다.

```css
:root {
	--color-base-100: oklch(98% 0.003 247.858); /* Background */
	--color-base-200: oklch(96% 0.007 247.896); /* Elevated surface */
	--color-base-300: oklch(92% 0.013 255.508); /* Highest surface */
	--color-base-content: oklch(17% 0.042 265.755); /* Default text */
	--color-primary: oklch(52% 0.111 163.225); /* Primary accent */
	--color-primary-content: oklch(98% 0.015 166.113);
	--color-secondary: oklch(53% 0.098 221.723);
	--color-secondary-content: oklch(98% 0.012 200.873);
	--color-accent: oklch(44% 0.017 285.786);
	--color-accent-content: oklch(98% 0 0);
	--color-neutral: oklch(44% 0.043 257.281);
	--color-neutral-content: oklch(98% 0.003 247.858);
	--color-info: oklch(53% 0.115 237.323);
	--color-info-content: oklch(98% 0.01 236.62);
	--color-success: oklch(52.5% 0.143 130.85);
	--color-success-content: oklch(98% 0.02 120.757);
	--color-warning: oklch(80% 0.16 86.047);
	--color-warning-content: oklch(24% 0.05 80);
	--color-error: oklch(56% 0.2 16.439);
	--color-error-content: oklch(98% 0.008 12.422);
}
```

각 `--color-*` 역할에는 대응하는 `--color-*-content` 변수가 있어, 그 위에 그려질 전경(텍스트·아이콘) 색상을 정합니다. 덕분에 기본 색상을 바꿔도 대비가 자동으로 유지됩니다.

기본 제공 값은 각 역할과 `-content`의 대비를 4.5:1 이상(WCAG AA)으로 유지하면서 색감이 살아 있을 만큼 밝게 잡았고, 기본 표면 위의 `base-content` 80% 불투명도 텍스트는 7:1 이상으로 유지합니다. 색을 바꿨다면 짝을 다시 확인하세요. `warning`은 라이트 모드에서 값이 너무 밝아 밝은 표면 위의 텍스트로는 읽기 어려운 유일한 역할이며, 대신 어두운 `-content`를 씁니다. 기본 `theme.css` 끝의 `@media (prefers-contrast: more)` 블록은 OS에서 대비 강화를 요청한 방문자에게 `base-content`를 완전한 검정 또는 흰색으로 바꾸고, 그래프 선을 강화하며, 라이트 테마의 역할 색을 7:1(WCAG AAA)까지 어둡게 합니다. 이 동작을 원한다면 그대로 두고, 역할 색을 바꿨다면 더 어두운 값도 그 블록에 직접 넣으세요. [Theme Generator](/theme-generator)에서 내보낸 테마에는 이 블록이 고른 색에 맞춰 채워져 있고, 4.5:1에 못 미치는 역할은 도구가 표시해 줍니다.

:::note[색상 형식]
값은 [OKLCH 색공간](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/oklch)을 사용합니다. 원한다면 `rgb()`, `hsl()`, hex 값을 써도 되지만, OKLCH가 팔레트 전반에 걸친 지각적 밝기를 더 예측 가능하게 만들어 줍니다.
:::

## 기본 설정 변경 (`config.js`) \{#changing-basic-settings-configjs\}

:::tip[시각적 에디터가 더 편하다면]
docs 사이트에는 실시간 **[Config Editor](/config-generator)**가 함께 들어 있습니다. 파일을 직접 편집하지 않고도 유효한 `config.js`를 구성하고 내보낼 수 있습니다. 아래에 설명된 모든 필드를 다루므로, 이 레퍼런스 페이지는 각 필드의 역할을 이해하거나 기존 파일을 손으로 수정할 때 참고하세요.
:::

`config.js` 파일은 modernGraphTool의 동작과 관련된 다양한 설정을 담습니다. 텍스트 에디터로 열어 필요한 항목을 수정합니다.

:::caution[주의]
`config.js` 파일은 JavaScript 문법을 따릅니다. 문자열은 따옴표(`"` 또는 `'`)로 감싸고, 각 항목 끝에는 쉼표(`,`)를 붙여야 합니다(마지막 항목 제외). 수정한 뒤에는 문법 오류가 없는지 반드시 확인하세요.
:::

### `INITIAL_PHONES`

```javascript
// Brand : Sennheiser
// Model : IE200
// Suffix : (Foam Tip)
INITIAL_PHONES: ["Sennheiser IE200 (Foam Tip)"],

// You can add multiple phones to the list.
INITIAL_PHONES: ["Sennheiser IE200", "Sony IER-Z1R"],
```

페이지 로드 시 기본으로 표시할 Phone(측정 데이터)의 이름을 배열 형태로 지정합니다.

- `phone_book.json`에 정의된 브랜드 + 기기 이름을 사용해야 합니다.
  - 표시할 기기 이름에는 suffix가 포함될 수 있습니다. suffix를 지정하지 않으면 첫 번째 파일이 기본으로 표시됩니다.
- 여러 Phone(측정 데이터)을 동시에 표시할 수 있습니다.

### `INITIAL_TARGETS`

```javascript
INITIAL_TARGETS: ["Harman IE 2019v2 Target"],

// You can add multiple targets to the list.
INITIAL_TARGETS: ["Harman IE 2019v2 Target", "KEMAR DF Target"],
```

페이지 로드 시 기본으로 표시할 Target(타겟 커브)의 이름을 배열 형태로 지정합니다.

- `data/target` 폴더의 파일명(확장자 제외)을 사용합니다.

### `INITIAL_PANEL`

```javascript
INITIAL_PANEL: "graph",
```

페이지 로드 시 기본으로 표시될 패널을 지정합니다.

- `phone`, `graph`, `equalizer`, `misc` 중 하나를 선택할 수 있습니다.

### `NORMALIZATION`

```javascript
NORMALIZATION: {
  TYPE: "Hz",
  HZ_VALUE: 500,
},
```

그래프 정규화(Normalization) 기본 설정을 지정합니다.

#### `TYPE`

정규화 방식을 설정합니다.

- `Hz (특정 주파수 기준)` 또는 `Avg (300~3000Hz 평균 기준)` 중 하나를 선택할 수 있습니다.

#### `HZ_VALUE`

`TYPE`이 'Hz'로 설정된 경우, 입력된 숫자가 기본 주파수로 사용됩니다.

### `VISUALIZATION`

```javascript
VISUALIZATION: {
  ASPECT_RATIO: "16:9",
  DEFAULT_Y_SCALE: 60,
  LABEL: {
    LOCATION: "BOTTOM_LEFT",
    POSITION: {
      LEFT: "0", RIGHT: "45", UP: "21", DOWN: "0",
    },
    TEXT_SIZE: "11px",
    TEXT_WEIGHT: "650",
    MAX_ROWS: 10,
    BACKGROUND_OPACITY: 0.8,
    ENLARGE_ON_PHONE: false,
  },
  BASELINE_LABEL: {
    LOCATION: "TOP_LEFT",
    POSITION: {
      LEFT: "0", RIGHT: "0", UP: "0", DOWN: "0",
    },
    TEXT_SIZE: "15px",
    TEXT_WEIGHT: "500",
  },
  RIG_DESCRIPTION: "Measured with IEC 60318-4 (711)",
},
```

그래프 시각화 관련 설정을 지정합니다.

#### `ASPECT_RATIO`

주파수 응답 그래프의 종횡비를 설정합니다.

- `"16:9"` — 표준 와이드스크린 (800×450 viewBox).
- `"CrinGraph"` — CrinGraph의 비율과 동일 (800×346 viewBox).

#### `DEFAULT_Y_SCALE`

Y축(dB)의 기본 표시 범위를 설정합니다.

- 30, 40, 50, 60, 80 중 하나를 선택할 수 있습니다.

#### `LABEL`

그래프 위에 표시되는 범례(legend)의 위치, 크기, 굵기, 최대 줄 수를 설정합니다. 범례는 Phone/Target마다 알약 모양 칸 하나로, 이름과 그 아래에 각 선을 가리키는 단어(`Left`, `Right`, 샘플 측정값의 라벨) 및 그 뒤에 놓인 해당 선의 샘플을 보여줍니다. 샘플 세트의 커브를 둘 이상의 채널로 그리면 그 대신 측정값별로 묶어서 보여줍니다: 측정값의 라벨과, 그 측정값을 그린 채널마다 `Left`, `Right` 또는 `AVG` 및 선 샘플이 놓입니다. 측정값이 셋 이하이면 한 줄에 하나씩 놓이고, 그보다 많으면 칸 너비에 들어가는 경우에 한 줄에 둘 이상이 나란히 놓이며, 들어가지 않으면 한 줄에 하나씩 놓입니다. 기기와 EQ 커브를 함께 표시하면 EQ 적용 후의 선, 적용 전의 선, 각 측정값의 라벨 순으로 표시합니다. 이 선들을 여러 채널로 그리면 `With EQ · Left`, `Before EQ · Right`, `Sample 1 · Left`처럼 각 선 샘플 옆에 채널 이름을 표시합니다. 채널이 하나이면 기기 이름 뒤에 표시합니다. 생략 가능하며, 생략하면 아래 기본값이 적용됩니다.

- `LOCATION` : 범례 위치 — 기본값 `BOTTOM_LEFT`
  - `BOTTOM_LEFT`, `BOTTOM_RIGHT`, `TOP_LEFT`, `TOP_RIGHT` 중 선택. 오른쪽 모서리에서는 칸들의 오른쪽 끝이 맞춰지며, 칸 안의 글자는 그대로 왼쪽부터 읽습니다.
- `POSITION` : 범례 위치 세부 조정값 — 기본적으로 모서리에서 옆으로 45 단위, 위아래로 21 단위 안쪽에 놓입니다.
  - `x + RIGHT - LEFT`, `y + DOWN - UP` 으로, `LOCATION`이 가리키는 모서리를 기준으로 적용됩니다.
  - 생략한 항목은 그래프 안쪽 방향이면 기본값(`LEFT`, `RIGHT`는 45, `UP`, `DOWN`은 21), 바깥쪽 방향이면 0이 됩니다. 입력한 항목은 `"0"`을 포함해 입력한 값 그대로 적용됩니다.
- `TEXT_SIZE` : 범례 글자 크기 (px 단위) — 기본값 `"11px"`. 이름 아래의 줄은 조금 더 작게(11일 때 10) 그려집니다. 범례는 그래프 너비와 관계없이 이 크기를 유지합니다(`ENLARGE_ON_PHONE` 참조). 포인터 값 표시도 같은 크기를 사용하며, 이 값을 지정하지 않으면 `12px`입니다. 포인터 값 표시의 글자는 600px보다 좁게 그려진 그래프에서 화면상 최소 9px 높이로 유지됩니다.
- `TEXT_WEIGHT` : 이름 굵기 (100 ~ 900 사이의 숫자) — 기본값 `"650"`. 기기나 타겟의 이름에 적용됩니다. 이름 뒤에 오는 variant의 `suffix`(예: `Foam Tip`)는 설명이나 이름 아래의 줄과 마찬가지로 항상 보통 굵기(400)로 표시됩니다. 단, 측정값별로 묶어 표시한 샘플 세트의 측정값 라벨은 600으로 표시되며, 이 값이 더 가늘면 이 값으로 표시됩니다.
- `MAX_ROWS` : 범례에 표시할 최대 줄 수 — 기본값 `10`. 그래프 너비와 관계없이 같습니다. 칸 안의 모든 줄을 셉니다: 이름, 이름 아래로 내려간 설명, 샘플이 놓인 각 줄. 칸은 통째로 표시되거나 빠지며, 한도를 넘으면 마지막에 `+N more` 칸이 붙습니다. 첫 번째 칸은 그 칸의 줄 수만으로 한도를 넘더라도 항상 표시됩니다. `ENLARGE_ON_PHONE`을 켠 경우 좁은 그래프에서는, 칸들이 그래프 영역보다 높아지지 않도록 더 적은 줄만 표시될 수 있습니다.
- `BACKGROUND_OPACITY` : 칸 배경의 불투명도, `0`(투명)부터 `1`(불투명)까지 — 기본값 `0.8`. 값을 낮추면 범례 뒤를 지나는 커브가 비쳐 보입니다. 예를 들어 왼쪽 아래 범례 밑으로 떨어지는 오픈형 헤드폰의 저음 롤오프가 그렇습니다. 배경만 옅어지며, 테두리와 이름, 샘플은 그대로 선명합니다. 0에서 1 사이가 아닌 값은 무시됩니다. 포인터 판독값의 배경은 불투명한 그대로입니다.
- `ENLARGE_ON_PHONE` : 600px보다 좁게 그려진 그래프에서 범례 글자를 화면상 최소 9px 높이가 되도록 더 크게 그릴지 여부 — 기본값 `false`. 기본적으로 범례는 다른 그래프 도구처럼 휴대폰에서도 데스크톱과 같은 비율로 그려지므로, 어느 쪽에서 찍은 스크린샷이든 똑같이 보입니다. 대신 휴대폰에서는 확대하거나 가로로 돌리기 전까지 글자가 작습니다(360px 너비의 그래프에서 약 5px). `true`로 설정하면 휴대폰에서도 범례를 읽기 쉽지만, 범례가 커져 커브를 더 많이 가립니다. 포인터 판독값은 항상 크게 그려집니다.

#### `BASELINE_LABEL`

베이스라인(보정) 타겟이 활성화되어 있을 때 그래프에 표시되는 베이스라인 라벨의 위치, 크기, 굵기 등을 설정합니다.

- `MAX_ROWS`, `BACKGROUND_OPACITY`, `ENLARGE_ON_PHONE`을 제외하고 위의 `LABEL`과 동일한 옵션을 사용할 수 있습니다.

#### `RIG_DESCRIPTION`

그래프 우측 상단에 표시될 측정 장비 설명을 입력합니다.

### `INTERFACE`

```javascript
INTERFACE: {
  PREFERRED_DARK_MODE_THEME: "light",
  PANEL_POSITION: "left",
  ALLOW_REMOVING_PHONE_FROM_SELECTOR: true,
  SWITCH_PHONE_PANEL_ON_BRAND_CLICK: true,
  SHOW_BRAND_SUFFIX_IN_DEVICE_NAME: false,
  SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: false,
  TARGET: {
    ALLOW_MULTIPLE_LINE_PER_TYPE: true,
    OMIT_TARGET_SUFFIX: true,
    COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: true },
  },
  HIDE_DEV_DONATE_BUTTON: false,
},
```

사용자 인터페이스 관련 설정을 지정합니다.

#### `PREFERRED_DARK_MODE_THEME`

다크 모드 설정을 지정합니다.

- `light`, `dark`, `system` 중 선택.

#### `PANEL_POSITION`

데스크톱 UI에서 메뉴 + 패널 열이 표시될 위치를 설정합니다. 모바일 UI에는 영향을 주지 않습니다.

- `left`(기본값 — 컨트롤이 왼쪽, 그래프가 오른쪽; 기존 CrinGraph 레이아웃과 동일) 또는 `right`(그래프가 왼쪽, 컨트롤이 오른쪽) 중 선택.

#### `ALLOW_REMOVING_PHONE_FROM_SELECTOR`

Phone(측정 데이터) 선택기에서 이미 추가된 항목을 다시 선택했을 때 그래프에서 제거할지 여부를 설정합니다.

- `true`, `false` 중 선택.

#### `SWITCH_PHONE_PANEL_ON_BRAND_CLICK`

모바일 UI에서 브랜드 버튼 클릭 시 자동으로 기기 목록으로 전환할지 여부를 설정합니다.

- `true`, `false` 중 선택.

#### `SHOW_BRAND_SUFFIX_IN_DEVICE_NAME`

`phone_book.json`에 적은 [브랜드 `suffix`](./manage-data.mdx#brand-객체-키)를 기기 목록, 그래프 범례, 다운로드 파일 이름 등의 기기 이름에도 표시할지 여부를 설정합니다.

- `true`, `false` 중 선택 (기본값 `false` — CrinGraph처럼 브랜드 목록에만 표시).
- 어느 쪽이든 접미사로 기기를 검색할 수 있고, 기존 공유 링크도 그대로 열립니다.

#### `SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD`

처음 방문한 사용자에게 [Frequency Tutorial](../features/frequency-tutorial.mdx) 띠를 그래프 아래에 표시할지 여부를 설정합니다. 방문자는 그래프 툴바의 **주파수 가이드** 버튼으로 켜고 끌 수 있으며, 방문자의 선택이 이 기본값보다 우선합니다.

- `true`, `false` 중 선택 (기본값 `false` — 그래프와 패널 공간을 위해 숨김).

#### `TARGET`

Target 선택기 관련 설정을 지정합니다.

##### `ALLOW_MULTIPLE_LINE_PER_TYPE`

타입별로 Target 목록을 여러 줄로 표시할지 여부를 설정합니다. 이 경우 목록을 접을 수 있는 섹션으로 감쌉니다.

- `true`, `false` 중 선택.

##### `OMIT_TARGET_SUFFIX`

각 타겟 항목마다 'Target' 접미어를 생략할지 여부를 설정합니다.

- `true`, `false` 중 선택.

##### `COLLAPSE_TARGET_LIST_ON_INITIAL`

타겟 목록을 접힌 상태로 시작할지 여부를 설정합니다. 목록을 접을 수 있게 만드는 `ALLOW_MULTIPLE_LINE_PER_TYPE`가 `true`일 때만 적용됩니다.

- 모든 기기에 같은 설정을 쓰려면 `true`, `false` 중 선택하고, 데스크톱과 모바일 레이아웃을 따로 지정하려면 `{ DESKTOP: …, MOBILE: … }`를 사용합니다 (모바일 레이아웃은 너비 1000px 미만에서 사용됩니다). 객체에서 빠진 레이아웃은 펼친 상태로 시작합니다.
- 키를 생략하면 목록은 펼친 상태로 시작합니다.
- 이 설정은 페이지를 열 때 한 번만 읽습니다. 방문자가 직접 목록을 펼치거나 접으면, 그 선택이 방문 동안 유지됩니다.

#### `HIDE_DEV_DONATE_BUTTON`

'기부' 버튼을 숨길지 여부를 설정합니다.

- `true`, `false` 중 선택.

### `URL`

```javascript
URL: {
  AUTO_UPDATE_URL: true,
  COMPRESS_URL: true,
},
```

- `AUTO_UPDATE_URL`: 선택된 기기 및 타겟에 따라 URL을 자동으로 업데이트할지 여부를 설정합니다.
  - `true`, `false` 중 선택.
- `COMPRESS_URL`: URL을 압축할지 여부를 설정합니다.
  - 활성화하면 base62 알고리즘을 사용해 URL을 압축합니다.
  - `true`, `false` 중 선택.

### `RANKING`

기기 선택 목록에서 펼쳐진 기기 항목에 표시되는 등급 표시를 설정합니다. **서로 독립적인 두 가지 기능**으로 구성되어 있으며, 대부분의 배포에는 첫 번째만 필요합니다.

1. **등급에 링크 걸기.** `URL`만 설정하면 `phone_book.json`에 이미 들어 있는 `reviewScore`가 링크로 바뀝니다 — 스프레드시트, 리뷰 사이트, [squigRanking](https://github.com/potatosalad775/squigRanking) 페이지 등 어디로든 연결할 수 있습니다. 시트를 불러오지 않으며 점수 자체는 달라지지 않습니다.
2. **게시된 CSV에서 등급 읽어오기.** `CONFIG_URL` 또는 `SOURCE`를 설정하면 스프레드시트가 등급의 원본이 되어, `phone_book.json`을 건드리지 않고 시트 수정만으로 등급이 갱신됩니다. 선택 기능이며, 네트워크를 사용하는 쪽은 이 기능뿐입니다.

```javascript
// 전체가 선택 기능입니다 — RANKING을 생략하면 기존 동작이 그대로 유지됩니다.
// (phone_book.json의 점수가 링크 없는 일반 텍스트로 표시)

// 1. 링크만. 모든 랭킹 페이지, 스프레드시트, 블로그에 사용할 수 있습니다:
RANKING: {
  URL: "https://docs.google.com/spreadsheets/.../pubhtml",  // 매개 변수 없음 → 그대로 사용
},

// 2. 동일한 서버의 squigRanking 페이지, 해당 시트에서 등급을 읽어옴:
RANKING: {
  URL: "/ranking/?type={type}#{slug}",
  TYPE: "earphone",
  CONFIG_URL: "/ranking/ranking-config.js",
},

// 3. squigRanking 없이 일반 CSV만 사용:
RANKING: {
  URL: "https://reviews.example.com/#{slug}",
  SOURCE: {
    CSV_URL: "https://docs.google.com/spreadsheets/d/e/.../pub?output=csv",
    RANK_COLUMN: "Rank",
    SCALE: [
      { value: "S", color: "#6c63ff" },
      { value: "A", color: "#00bfff" },
      { value: "B", color: "#8bc34a" },
    ],
  },
},
```

| 옵션         | 설명                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------- |
| `URL`        | 등급 표시에 사용할 링크 템플릿. 비어 있거나 없으면 등급은 표시 전용이 됩니다.                                       |
| `TYPE`       | 이 배포가 해당하는 squigRanking `types` 키 (`earphone`, `headphone` 등). 시트 선택과 `{type}` 치환에 사용. 기본값 `earphone`. |
| `CONFIG_URL` | squigRanking의 `ranking-config.js` 주소. 시트 URL, 등급 열, 등급 스케일을 읽어옵니다.                                |
| `SOURCE`     | 게시된 CSV를 직접 선언. `CONFIG_URL`이 유효하면 무시됩니다.                                                          |
| `DISPLAY`    | `auto`(기본값), `badge`, `stars`, `text`. 아래 참조.                                                                 |
| `MATCH`      | `strict`(기본값) 또는 `loose`. 아래 참조.                                                                            |
| `CACHE_TTL`  | 불러온 시트를 다시 읽기까지의 시간(초). 기본값 `900`(15분).                                                          |

#### 링크

`URL`은 템플릿입니다. 다음 매개 변수가 각 행마다 대체되며 URL로 인코딩됩니다(단, `{slug}`는 `-`가 읽히도록 인코딩되지 않습니다).

| 매개 변수    | 설명                                                                                |
| ------------ | ----------------------------------------------------------------------------------- |
| `{brand}`    | 기기의 브랜드                                                                       |
| `{model}`    | 기기의 모델                                                                         |
| `{slug}`     | `{brand}-{model}` 소문자, 공백 → `-` (squigRanking의 `deepLink` 슬러그 형식과 일치) |
| `{fullName}` | `{brand} {model}` 결합                                                              |
| `{type}`     | `TYPE`에 설정한 값                                                                  |

템플릿에 **매개 변수가 없는 경우**(예: Google Sheet URL), 해당 입력값이 그대로 사용됩니다 — 슬러그나 쿼리 문자열이 추가되지 않습니다.

:::note[`{type}`은 자동 감지가 아닌 설정값입니다]
`phone_book.json`은 기기 타입을 기록하지 않으므로 `{type}`은 `TYPE`에 입력한 값 그대로입니다. 헤드폰 배포에는 `TYPE: "headphone"`이 필요합니다 — 설정하지 않으면 `{type}`은 `earphone`으로 해석되며, `CONFIG_URL`까지 함께 사용하는 경우 타입이 여러 개인 랭킹 설정에서는 잘못된 시트를 쓰는 대신 아예 시트를 고르지 않습니다.
:::

#### 시트에서 등급 읽어오기

`CONFIG_URL` 또는 `SOURCE` 중 **하나**를 설정합니다.

- **`CONFIG_URL`**은 squigRanking 배포의 `ranking-config.js`를 가리킵니다. 랭킹 페이지가 이 파일을 불러오는 방식 그대로 일반 `<script>`로 불러온 뒤, 시트 URL·등급 열·`scale`·카드 앵커 형식을 읽습니다. 등급 정의가 한 곳에만 남으므로, 랭킹 페이지에서 등급 색상이나 이름을 바꾸면 기기 목록에도 그대로 반영됩니다. 위에 나열된 키만 읽으며 나머지는 무시합니다 — 이 도구가 모르는 최신 `configVersion`도 문제가 되지 않습니다.
- **`SOURCE`**는 랭킹 페이지 없이 CSV를 직접 선언합니다. `CSV_URL`은 필수이며, `RANK_COLUMN`·`BRAND_COLUMN`·`MODEL_COLUMN`의 기본값은 각각 `Rank`·`Brand`·`Model`입니다. `SCALE`은 `{ value, color, textColor, label, score }` 항목을 순서대로 나열한 목록입니다. `ROW_FILTER: { FIELD, VALUES }`를 쓰면 조건에 맞는 행만 사용하므로, 이어폰 배포와 헤드폰 배포가 시트 하나를 공유할 수 있습니다.

알아두면 좋은 동작들:

- **일치하는 행이 없는 기기는 `phone_book.json`의 점수를 그대로 유지합니다.** 이 기능을 켜면 등급이 추가될 뿐, 이미 표시되던 등급이 사라지지는 않습니다. 등급 칸이 비어 있는 행은 행이 없는 것으로 간주합니다.
- **시트를 불러오지 못해도 달라지는 것은 없습니다** — 기능이 꺼져 있을 때와 똑같이 `phone_book.json` 기준으로 표시되며, 원인은 브라우저 콘솔에 기록됩니다(대개 404이거나, CORS 헤더 없이 제공된 CSV입니다).
- **시트는 한 번만 읽고 마는 것이 아닙니다.** `CACHE_TTL`초가 지나면 방문자가 기기 목록을 열 때 시트를 다시 불러오므로, 재배포 없이 수정된 등급이 반영됩니다. 다만 Google Sheets 자체도 게시된 CSV를 몇 분간 캐싱한다는 점을 감안하세요.
- **링크는 해당 행의 카드를 가리킵니다.** 행이 일치한 경우 `{slug}`는 폰북이 아니라 시트에 적힌 표기를 기준으로 만들어지므로, 두 파일의 표기가 달라도 링크가 올바른 카드로 연결됩니다.

#### `DISPLAY`

| 값       | 표시 방식                                                                                             |
| -------- | ----------------------------------------------------------------------------------------------------- |
| `auto`   | 스케일에 정의된 값이면 색상 배지, 단순 숫자면 0–5 별점, 그 외에는 일반 텍스트. **기본값.**            |
| `badge`  | 항상 배지. 스케일에 없는 값은 테마 기본 색상을 사용합니다.                                            |
| `stars`  | 항상 별점. 스케일의 `score`를 사용하며, 숫자로 환산할 수 없는 값은 텍스트로 표시됩니다.               |
| `text`   | 항상 일반 텍스트.                                                                                     |

배지의 글자 색은 스케일에 `textColor`가 명시되지 않은 경우 `color`와의 명도 대비를 계산해 자동으로 정해집니다.

:::caution[숫자 스케일을 쓰면 표시 방식이 바뀝니다]
`auto`에서는 기존에 `reviewScore: 4`를 ★★★★☆로 보여주던 배포라도, 스케일이 `4`를 하나의 단계로 정의하는 순간 **배지**로 표시됩니다. 스케일 정의가 "숫자다"라는 사실보다 더 구체적인 정보이기 때문입니다. 별점을 유지하려면 `DISPLAY: "stars"`로 설정하세요.
:::

#### `MATCH`

두 파일 모두 상대를 가리키는 식별자를 갖고 있지 않으므로, 시트의 행은 브랜드와 모델명으로 기기와 대응시킵니다.

- **`strict`**(기본값)는 대소문자·공백·문장 부호를 정규화한 뒤의 완전 일치만 허용합니다 — 따라서 `True-Ear` / `Projekt.Wen`도 `TrueEar` / `Projekt Wen`과 일치합니다.
- **`loose`**는 부분 일치까지 허용합니다. 더 많은 기기가 일치하는 대신, 잘못 일치하는 경우도 늘어납니다. 예를 들어 `Blessing 2`는 `Blessing 2 Dusk` 행과 일치해 그 등급을 그대로 표시하게 됩니다.

기본값이 `strict`인 것은 의도된 선택입니다 — 등급이 표시되지 않는 기기는 눈에 띄어 시트에서 바로 고칠 수 있지만, *다른 기기의* 등급이 표시되는 경우에는 전혀 이상해 보이지 않기 때문입니다.

:::note[`RANKING_URL`에서 이전하기]
`RANKING_URL`은 계속 동작하며 `RANKING.URL`의 대체값으로 읽히므로 기존 배포는 그대로 유지됩니다. 새로 설정할 때는 `RANKING.URL`을 사용하세요. 시트에서 등급을 읽어오는 기능은 새 객체 형식에서만 지원됩니다.
:::

### `CDN_MODE`

```javascript
CDN_MODE: {
  MAJOR_VERSION: 2,
  // BASE: "https://cdn.jsdelivr.net/gh/potatosalad775/modernGraphTool@cdn",
  // BASE_PATH: "/headphones",
  // VERSIONS_URL: "https://raw.githubusercontent.com/potatosalad775/modernGraphTool/cdn/versions.json",
  // VERSION: "2.3.4",
  // BOOT_INTEGRITY: "sha384-…",
},
```

CDN 배포 관련 설정을 구성합니다. **`cdn-index.html`로 배포할 때만 사용되며**, 표준 `dist/` 배포에서는 이 섹션을 주석 처리한 채로 두세요.

- `MAJOR_VERSION` — 앱을 특정 메이저 버전에 고정합니다(예: `2`는 v2.x.x 안에서 자동 업데이트).
- `BASE` — 커스텀 CDN 기본 URL. CDN 자산을 직접 호스팅하는 고급 사용자만 바꿉니다.
- `BASE_PATH` — 배포 하위 경로(예: `"/headphones"`). 끝에 슬래시는 붙이지 마세요. **(서브)도메인 루트가 아닌 모든 배포에 반드시 필요합니다.** `example.com/headphones/`나 `username.squig.link/headphones/`에 사이트가 있다면 `BASE_PATH: "/headphones"`로 설정하세요. 사이트가 (서브)도메인 루트(예: `example.com/`, `username.squig.link/`)에 있을 때만 설정 없이 둡니다. 빠뜨리면 홈 페이지는 정상 로드되지만 공유 링크 딥 라우트가 모두 404가 됩니다. 거의 항상 필요한 이유는 [CDN 배포 가이드](./deployment/cdn.mdx#why-base_path-is-almost-always-required)에서 자세히 다룹니다.
- `VERSION` — 정확히 한 릴리스에 고정합니다(예: `"2.3.4"`). 사이트가 스스로 업데이트하지 않고, 로더도 더 이상 `versions.json`을 요청하지 않습니다. `MAJOR_VERSION`보다 우선합니다. [릴리스 고정하기](./deployment/cdn.mdx#pinning-a-release)를 참고하세요.
- `BOOT_INTEGRITY` — 그 릴리스의 `boot.json`에 대한 `sha384-…` 해시로, `VERSION`이 필요합니다. 로더는 이 해시와 일치하지 않는 `boot.json`으로는 시작하지 않습니다. 릴리스별 값은 `pins.json`에 게시됩니다.
- `VERSIONS_URL` — `versions.json`의 전체 URL. 기본적으로 로더는 `BASE`에서 `raw.githubusercontent.com` URL을 유도해 GitHub에서 직접 `versions.json`을 가져오며, jsDelivr를 거치지 **않습니다**. 의도된 동작입니다. jsDelivr 엣지 캐시는 오래된 `versions.json` 응답을 몇 시간씩 잡아 두는 일이 있어 새 릴리스가 사용자에게 닿는 시점이 늦어집니다. `versions.json`은 이 지연이 문제가 되는 유일한 파일이라 로더가 일부러 우회합니다. `cdn` 브랜치를 자체 포크로 호스팅하거나 GitHub이 아닌 출처에서 제공하는 경우에만 `VERSIONS_URL`을 재정의하세요.

:::note[표준 배포라면]
[사전 빌드 릴리스](./deployment/prebuilt.mdx) 방식(`dist/` 폴더 전체 업로드)을 쓴다면 이 섹션은 필요 없습니다. `cdn-index.html`을 사용하는 [CDN 배포](./deployment/cdn.mdx)에만 해당합니다.
:::

### `LANGUAGE`

```javascript
LANGUAGE: {
  LANGUAGE_LIST: [
    ["en", "English"], ["ko", "한국어"]
  ],
  ENABLE_I18N: true,
  ENABLE_SYSTEM_LANG_DETECTION: true,
},
```

- `LANGUAGE_LIST`: 사용 가능한 언어 목록을 설정합니다. 생략하면 modernGraphTool이 지원하는 모든 언어를 제공합니다.
  - 각 언어마다 `["언어코드", "언어이름"]` 형태로 추가합니다.
- `ENABLE_I18N`: 다국어 지원을 활성화할지 여부를 설정합니다.
  - 비활성화 시 언어 선택 UI가 제거되고, 영어만 표시됩니다.
  - `true`, `false` 중 선택.
- `ENABLE_SYSTEM_LANG_DETECTION`: 사용자의 시스템 언어를 자동으로 감지할지 여부를 설정합니다.
  - 비활성화 시 첫 방문은 영어로 시작합니다. 목록에 영어가 없으면 첫 번째 언어로 시작합니다.
  - `true`, `false` 중 선택.

### `PATH`

```javascript
PATH: {
  PHONE_MEASUREMENT: "./data/phones",
  TARGET_MEASUREMENT: "./data/target",
  PHONE_BOOK: "./data/phone_book.json",
},
```

- `PHONE_MEASUREMENT`: Phone(측정 데이터) 파일이 저장된 폴더 경로를 설정합니다.
- `TARGET_MEASUREMENT`: Target(타겟 커브) 파일이 저장된 폴더 경로를 설정합니다.
- `PHONE_BOOK`: Phone(측정 데이터) 정보가 기록된 `phone_book.json` 파일 경로를 설정합니다.

:::caution[주의]
특별한 경우가 아니라면 데이터 파일 경로는 **수정하지 않는 것**을 권장합니다. 특히 `phone_book.json` 파일의 경로를 수정하면 squig.link를 비롯한 서비스와의 호환성 문제가 발생할 수 있습니다.
:::

### `WATERMARK`

```javascript
WATERMARK: [
  {
    TYPE: "TEXT",
    CONTENT: "© 2025 modernGraphTool", LOCATION: "BOTTOM_RIGHT",
    SIZE: "15px", FONT_FAMILY: "sans-serif", FONT_WEIGHT: "600", COLOR: "#000000", OPACITY: "0.4",
  },
  // You can even put multiple TEXT or IMAGE in Array.
  // Randomly picked content will be rendered on every load.
  {
    TYPE: "IMAGE",
    SIZE: "50px", LOCATION: "TOP_LEFT", POSITION: {UP: "20", DOWN: "0", LEFT: "0", RIGHT: "10"}, OPACITY: "0.2",
    CONTENT: [
      "./assets/images/icon_1.png", "./assets/images/icon_2.png", "./assets/images/icon_3.png",
    ]
  }
],
```

그래프에 표시될 워터마크를 설정합니다.

- 여러 개의 워터마크를 동시에 표시할 수 있습니다. 각 워터마크는 `{}` 객체로 구분됩니다.
- modernGraphTool은 `TEXT`와 `IMAGE` 두 가지 워터마크 타입을 지원합니다.
  - 객체 내 `TYPE` 필드로 워터마크 타입을 지정합니다.

:::tip[팁]
modernGraphTool에서 사용할 이미지는 어느 경로에 있어도 되지만, `assets/images` 폴더에 두는 것을 권장합니다.
:::

<Tabs>
	<TabItem label="TEXT">
		- `TYPE` : 워터마크 타입을 지정합니다. - `TEXT`로 설정. - `CONTENT` : 워터마크에 표시될 텍스트를
		설정합니다. - 여러 개의 문자열을 배열 형태로 입력할 수 있습니다 (`[]`로 감쌈). - 2개 이상의
		문자열이 지정되면 첫 로드 시 무작위로 선택된 문자열이 표시됩니다. - `LOCATION` : 워터마크 위치를
		설정합니다. - `TOP_LEFT`, `TOP_RIGHT`, `BOTTOM_LEFT`, `BOTTOM_RIGHT` 중 선택. - `SIZE` :
		워터마크 크기 (px 단위). - `FONT_FAMILY` : 워터마크 폰트. - `FONT_WEIGHT` : 워터마크 폰트 굵기
		(100 ~ 900 중 백 단위 숫자). - `COLOR` : 워터마크 색상 (HEX 코드). - `OPACITY` : 워터마크 투명도
		(0 ~ 1).
	</TabItem>
	<TabItem label="IMAGE">
		- `TYPE` : 워터마크 타입을 지정합니다. - `IMAGE`로 설정. - `CONTENT` : 워터마크에 표시될 이미지
		파일 경로를 설정합니다. - 여러 개의 이미지 파일 경로를 배열 형태로 입력할 수 있습니다 (`[]`로
		감쌈). - 2개 이상의 이미지 경로가 지정되면 첫 로드 시 무작위로 선택된 이미지가 표시됩니다. -
		`LOCATION` : 워터마크 위치를 설정합니다. - `TOP_LEFT`, `TOP_RIGHT`, `BOTTOM_LEFT`,
		`BOTTOM_RIGHT` 중 선택. - `SIZE` : 워터마크 크기 (px 단위). - `POSITION` : 워터마크 위치 세부
		조정. - `UP`, `DOWN`, `LEFT`, `RIGHT` 필드로 워터마크의 상하좌우 위치를 설정합니다 (px 단위). -
		`OPACITY` : 워터마크 투명도 (0 ~ 1).
	</TabItem>
</Tabs>

### `TARGET_MANIFEST`

```javascript
TARGET_MANIFEST: [
  { type:"Harman",      files:["Harman IE 2019v2","Harman IE 2017v2"] },
  { type:"Neutral",     files:["KEMAR DF (KB006x)","ISO 11904-2 DF","IEF Neutral 2023"] },
  { type:"Reviewer",    files:["Banbeucmas","HBB","Precogvision","Super 22 Adjusted"] },
  { type:"Preference",  files:["AutoEQ","Rtings","Sonarworks"] },
  { type:"Δ",           files:["Universal ∆"] }
],
```

Target 선택기에 표시될 타겟을 그룹화하고 정렬하는 방식을 정의합니다.

- `type` 필드는 타겟 그룹의 이름을 정의합니다.
- `files` 필드는 해당 그룹에 속하는 타겟들의 파일 이름을 배열 형태로 지정합니다.

:::tip[다국어 지원]
`TARGET_MANIFEST`는 다국어 구성을 지원합니다. 자세한 내용은 아래 [다국어 지원](#multilingual-support-configjs) 항목을 참고하세요.
:::

### `SAMPLES`

```javascript
SAMPLES: {
  DEFAULT_COUNT: 1,
  DEFAULT_DISPLAY: ["avg"],
  FILL_OPACITY: 0.3,
  FILL_RANGE: "minmax",
},
```

**샘플 세트**의 사이트 전역 기본값입니다. 샘플 세트란 여러 번 측정한 variant를
말합니다(반복 측정, 착용 위치 스윕, 이어패드별 측정 등). `phone_book.json` 쪽은
[샘플 세트](./manage-data.mdx#sample-sets)를 참고하세요.

- `DEFAULT_COUNT`: variant가 자체 `samples`를 선언하지 않았을 때의 측정 횟수.
  데이터베이스의 모든 기기를 같은 횟수로 측정하는 경우가 아니라면 `1`로 두세요.
  그런 경우라면 항목마다 적는 대신 여기서 한 번만 지정하면 됩니다.
- `DEFAULT_DISPLAY`: `display`를 선언하지 않은 샘플 세트를 그리는 방식. 다음의 조합:
  - `"avg"` — 모든 측정의 평균 곡선.
  - `"curves"` — 각 측정을 개별 곡선으로.
  - `"fill"` — 측정값이 얼마나 달라지는지 보여주는 음영 밴드.
    `["avg", "fill"]`은 평균선과 그 주위의 편차 밴드를 함께 그립니다.
- `FILL_OPACITY`: 음영 밴드의 투명도 (0 ~ 1).
- `FILL_RANGE`: 주파수마다 음영 밴드가 세트를 어디까지 덮을지 정합니다. 세트별로는
  `phone_book.json`의 [`fillRange`](./manage-data.mdx#sample-sets)로 바꿀 수 있습니다.
  - `"minmax"`(기본값) — 가장 낮은 측정부터 가장 높은 측정까지.
  - `"percentile"` — 5~95 백분위수 구간. 유독 튀는 측정 하나에 밴드가 덜 넓어집니다.
    측정이 10회 안팎 이상인 세트에 알맞고, 3회라면 `"minmax"`와 거의 같아 보입니다.
    개별 측정 곡선이 밴드 밖으로 살짝 나갈 수 있습니다.

:::note[더 이상 사용되지 않음: `MULTI_SAMPLE`, `HPTF`]
`SAMPLES`가 두 섹션을 모두 대체하며, 예전 섹션은 **향후 릴리스에서 제거될
예정입니다.** 지금은 폴백으로 계속 읽히므로 기존 `config.js`도 그대로 동작하지만,
다음에 파일을 손볼 때 `SAMPLES`를 설정하고 예전 섹션은 지우세요.
[Config Editor](/config-generator)가 이 변환을 대신해 줍니다. 현재 `config.js`를
불러온 뒤 다시 내보내면 됩니다. `phone_book.json`의 `hptfs[]` 키도 마찬가지이며,
[데이터 관리](./manage-data.mdx#deprecated-hptfs) 문서를 참고하세요.

- `MULTI_SAMPLE.DEFAULT_DISPLAY: "average"` → `DEFAULT_DISPLAY: ["avg"]`
- `MULTI_SAMPLE.DEFAULT_DISPLAY: "all"` → `DEFAULT_DISPLAY: ["avg", "curves"]`
- `HPTF.FILL_OPACITY` → `SAMPLES.FILL_OPACITY`

`HPTF.DEFAULT_DISPLAY`에 대응하는 `SAMPLES` 설정은 없습니다. 이 값은
`phone_book.json`의 예전 `hptfs[]` 항목에만 적용될 뿐 샘플 세트 전반의 사이트 기본값을
정하지 않습니다. 해당 항목을 `variants[]`로 옮기고 각자 `display`를 지정하세요.
:::

### `TRACE_STYLING`

```javascript
TRACE_STYLING: {
  PHONE_TRACE_THICKNESS: 2,
  TARGET_TRACE_THICKNESS: 1,
  CURVE_COLOR_PALETTE: [
    "#0072B2", "#E69F00", "#009E73", "#CC79A7",
    "#56B4E9", "#D55E00", "#F0E442",
  ],
  CURVE_COLOR_PALETTE_RANDOMIZE: false,
  TARGET_TRACE_DASH: [{ name: "KEMAR DF (KB006x)", dash: "10 10" }],
  TARGET_TRACE_COLOR: [{ name: "KEMAR DF (KB006x)", color: "#7a8ea8" }],
},
```

그래프 선의 굵기, 점선 스타일, 색상 팔레트 등을 설정합니다. 특정 타겟의 선 스타일과 색을 다르게 지정할 수도 있습니다.

- `PHONE_TRACE_THICKNESS` : Phone(측정 데이터) 그래프 선의 굵기를 설정합니다 (px 단위).
- `TARGET_TRACE_THICKNESS` : Target(타겟 커브) 그래프 선의 굵기를 설정합니다 (px 단위).
- `CURVE_COLOR_PALETTE` : 새 그래프 선에 색을 할당할 때 순서대로 사용되는 색상 팔레트.
  - 모든 CSS 색상 표기를 입력받습니다 (`#hex`, `oklch(...)`, `hsl(...)`, `rgb(...)`).
  - 팔레트가 모두 소진되었거나 사용자가 직접 고른 색과 너무 가까운 경우, modernGraphTool은 OKLCH 기반 자동 생성으로 전환하여 그래프에 이미 표시된 모든 색과 시각적으로 가장 거리가 먼 색을 선택합니다.
  - 비워 두거나 생략하면 기본 [Okabe-Ito](https://jfly.uni-koeln.de/color/) 팔레트(색맹 친화적인 7가지 색, 어두운 테마에서 보이지 않는 검은색은 제외)가 사용됩니다.
  - 색상 선택기의 **랜덤** 버튼은 현재 선의 색, 그리고 그래프에 표시된 다른 모든 선의 색과 다른 팔레트 색을 고릅니다. 남은 색이 없거나 팔레트가 설정되지 않은 경우, 그래프 배경(`--color-graph-bg`, 투명이면 `--color-base-100`)에서 잘 보이는 밝기의 색을 생성합니다. 팔레트에 지정한 색은 항상 그대로 사용됩니다.
- `CURVE_COLOR_PALETTE_RANDOMIZE` : `true`로 설정하면 페이지가 로드될 때마다 `CURVE_COLOR_PALETTE` 순서가 한 번 무작위로 섞여, 매 세션이 서로 다른 색으로 시작합니다.
  - 섞인 순서는 한 세션 내에서는 그대로 유지되므로 추가 / 실행취소 / 다시실행이 일관되게 동작합니다.
  - `CURVE_COLOR_PALETTE`가 비어 있거나 생략된 경우에는 효과가 없습니다.
  - 기본값은 `false`입니다.
- `TARGET_TRACE_DASH` : 특정 타겟의 선 스타일을 설정합니다.
  - `name` 필드는 타겟의 이름을 지정합니다.
  - `dash` 필드는 타겟의 선 스타일을 설정합니다.
    - 'stroke-dasharray' 속성에 따른 값을 입력받습니다. 자세한 설명은 [MDN 문서](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/stroke-dasharray)를 참고하세요.
    - `0 1`로 설정하면 선이 표시되지 않습니다.
    - `1 0`으로 설정하면 선이 실선으로 표시됩니다.
    - `null`로 설정하거나 목록에 타겟을 넣지 않으면 [선 스타일](../guide-for-users/appearance-and-language.mdx#per-curve-color)이 자동으로 지정됩니다.
- `TARGET_TRACE_COLOR` : 특정 타겟이 처음에 가질 색을 설정합니다.
  - `name` 필드는 타겟의 이름을 지정합니다. `TARGET_TRACE_DASH`와 같은 방식으로 적습니다.
  - `color` 필드는 불투명한 색을 입력받습니다: `#rgb` 또는 `#rrggbb`, 숫자만 쓴 `oklch(L C H)`, `rgb(...)`, `hsl(...)`, CSS 색 이름. 투명도가 있는 값이나 색이 아닌 값은 무시되고, 타겟은 기본 색을 받습니다.
  - 항목이 없는 타겟에는 기본 색이 지정됩니다. 그래프의 첫 타겟은 중립적인 회색이고, 그다음 타겟부터는 서로 다른 옅은 색조(청회색, 황토색, 녹회색 등)를 차례로 받으므로 여러 타겟을 구분할 수 있습니다. 이 색조는 `CURVE_COLOR_PALETTE`보다 채도가 훨씬 낮아 타겟이 측정 데이터처럼 보이지 않으며, 팔레트의 색을 차지하지도 않습니다.
  - 방문자는 색상 선택기에서 타겟의 색을 여전히 바꿀 수 있습니다.

### `TOPBAR`

```javascript
TOPBAR: {
  TITLE: {
    //TYPE: "TEXT", CONTENT: "modernGraphTool",
    //TYPE: "IMAGE", CONTENT: "./assets/images/sample.jpg",
    //ALT: "modernGraphTool",
    TYPE: "HTML", CONTENT: "<span>modernGraphTool</span>",
  },
  LINK_LIST: [
    { TITLE: "Home", URL: "/" },
    { TITLE: "Docs", URL: "https://example.com/docs" },
  ],
},
```

페이지 상단 바의 제목과 링크 목록을 설정합니다.

- `TITLE` : 페이지 상단 바의 제목을 설정합니다.
  - `TYPE` : 제목의 타입을 지정합니다.
    - `TEXT`로 설정하면 텍스트 형식의 제목이 표시됩니다.
    - `IMAGE`로 설정하면 이미지 형식의 제목이 표시됩니다.
    - `HTML`로 설정하면 HTML 형식의 제목이 표시됩니다.
  - `CONTENT` : 제목의 내용을 설정합니다.
    - `TYPE`이 `TEXT`인 경우, 텍스트 형식의 제목을 설정합니다.
    - `TYPE`이 `IMAGE`인 경우, 이미지 파일 경로를 설정합니다.
    - `TYPE`이 `HTML`인 경우, HTML 형식의 제목을 설정합니다. 제목에는 제목 태그(`<h1>`–`<h6>`)를 쓰지 마세요. 페이지에 이미 자체 제목이 있고, 이 제목은 홈 링크 안에 들어갑니다.
  - `ALT` : 선택 사항입니다. 스크린 리더와 페이지의 숨겨진 메인 제목에 쓰이는, 사이트 이름을 나타내는 일반 텍스트입니다.
    - 이미지에는 텍스트가 없고 HTML 제목은 마크업이므로, `TYPE`이 `IMAGE` 또는 `HTML`일 때 설정하세요. `TEXT` 제목은 그 자체가 이름이므로, `ALT`는 제목 내용이 비어 있을 때만 대신 쓰입니다.
    - `IMAGE` 제목에서는 이미지의 대체 텍스트가 되며, 홈 링크는 사이트 이름 다음에 "홈"이 이어지는 형태로 읽힙니다. 설정하지 않으면 링크는 "홈"만 읽힙니다.
    - `LINK_LIST`와 같은 다국어 형식(`{ default: "…", i18n: { ko: "…" } }`)을 쓸 수 있습니다.
    - 생략하면 아무것도 달라지지 않습니다.
- `LINK_LIST` : 페이지 상단 바의 링크 목록을 설정합니다.
  - `TITLE` 필드는 링크의 제목을 지정합니다.
  - `URL` 필드는 링크의 URL을 지정합니다.
  - 외부 URL에는 반드시 `http(s)://`를 포함해야 합니다.
  - 상단 바에 다 들어가지 않는 링크는 목록의 끝에서부터 **더보기** 메뉴로 옮겨지므로, 중요한 링크를 앞쪽에 두세요.

:::tip[다국어 지원]
`LINK_LIST`와 `TITLE.ALT`는 다국어 구성을 지원합니다. 자세한 내용은 아래 [다국어 지원](#multilingual-support-configjs) 항목을 참고하세요.
:::

### `PREFERENCE_BOUND`

```javascript
PREFERENCE_BOUND: {
  ENABLE_BOUND_ON_INITIAL_LOAD: false,
  BOUND_LIST: [
    { target: "KEMAR DF (KB006x)" },
    { name: "5128", target: "5128 DF", upper: "Bounds U 5128.txt", lower: "Bounds D 5128.txt" },
  ],
  COLOR_FILL: "rgba(180,180,180,0.2)",
  COLOR_BORDER: "rgba(120,120,120,0.5)",
},
```

그래프에 음영으로 상·하한 선호 범위를 표시하는 선호도 경계(Preference Bound) 오버레이를 설정합니다. 방문자는 타겟 목록 맨 아래 줄에서 경계를 하나 고르거나, 아무것도 고르지 않을 수 있습니다.

- `ENABLE_BOUND_ON_INITIAL_LOAD` — 페이지 로드 시 `BOUND_LIST`의 첫 항목을 선택할지 여부.
  - `true` 또는 `false`.
- `BOUND_LIST` — 선택할 수 있는 경계 목록. 비어 있으면 기능이 꺼집니다. 각 항목은 다음 값을 받습니다.
  - `target` (필수) — 기준 DF 타겟. 타겟 폴더에 있는 이름 그대로 적으며, ` Target`이 없으면 자동으로 붙습니다.
  - `name` (선택) — 버튼에 표시할 이름. 기본값은 타겟 이름이며, 항목끼리 겹치면 안 됩니다. `{ default, i18n }` 형식도 받습니다.
  - `upper` / `lower` (선택) — `data/` 기준 경계 파일 경로. 기본값은 `Bounds U.txt` / `Bounds D.txt`.
- `BASE_DF_TARGET_FILE` (이전 방식) — `BOUND_LIST`가 없을 때만, 기본 경계 파일을 쓰는 단일 항목으로 사용됩니다.
- `COLOR_FILL` — 음영 영역을 채울 색상 (CSS 색상 값).
- `COLOR_BORDER` — 경계선 색상 (CSS 색상 값).

:::note[데이터 파일]
각 항목의 경계 파일(따로 지정하지 않으면 `Bounds U.txt` / `Bounds D.txt`)이 `data/` 폴더에 있어야 해당 경계가 표시됩니다. 여러 경계를 제공하는 경우는 [선호도 경계](../features/preference-bound.mdx#offering-more-than-one-bound)를 참조하십시오.
:::

### `TARGET_CUSTOMIZER`

```javascript
TARGET_CUSTOMIZER: {
  CUSTOMIZABLE_TARGETS: ["KEMAR DF (KB006x) Target", "ISO 11904-2 DF"],
  FILTERS: [
    { id: "tilt", name: "Tilt", type: "TILT", freq: 0, q: 0 },
    { id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707 },
    { id: "treble", name: "Treble", type: "HSQ", freq: 2500, q: 0.42 },
    { id: "ear", name: "Ear", type: "PK", freq: 2750, q: 1 },
    { id: "pssr", name: "PSSR", type: "HSQ", freq: 500, q: 0.4 },
  ],
  FILTER_PRESET: [
    { name: "Harman 2013", filter: { bass: 6.6, treble: -1.4 } },
    { name: "Harman 2015", filter: { bass: 6.6, treble: -3, ear: -1.8 } },
    { name: "Harman 2018", filter: { bass: 4.8, treble: -4.4 } },
  ],
  INITIAL_TARGET_FILTERS: [
    { name: "KEMAR DF (KB006x)", filter: { tilt: -0.8, bass: 6 } },
    { name: "ISO 11904-2 DF", filter: { tilt: -0.8, bass: 6 } },
  ],
},
```

특정 타겟 커브에 타겟별 필터 조정을 적용할 수 있는 Target Customizer를 설정합니다.

- `CUSTOMIZABLE_TARGETS` — 커스터마이즈할 수 있는 타겟 파일 이름 배열.
- `FILTERS` — 사용 가능한 필터 정의. 각 필터는 다음 항목을 가집니다.
  - `id` — 필터 고유 식별자
  - `name` — 표시 이름. 번역을 쓸 수 있습니다. [필터 이름](#filter-names) 참고.
  - `type` — 필터 타입. `TILT`, `LSQ`(Low Shelf), `HSQ`(High Shelf), `PK`(Peaking) 중 하나
  - `freq` — 중심·코너 주파수 (Hz). 0보다 커야 합니다. `TILT`에는 주파수가 없으므로 `0`을 적거나 생략합니다.
  - `q` — Q값 (대역폭). 0보다 커야 합니다. `TILT`에는 Q도 없습니다.
  - `description` — 선택 사항. 슬라이더 옆 정보 버튼을 누르면 표시되는 설명. 서식, 문단, 번역을 쓸 수 있습니다. [필터 설명](#filter-descriptions) 참고.
  - `min`, `max`, `step` — 선택 사항. 슬라이더의 최솟값·최댓값·간격 (dB, `TILT`는 dB/oct). 생략한 항목은 기본값을 따릅니다: -20 ~ 20, 0.5 간격 (`TILT`는 -2 ~ 2, 0.1 간격). 작은 보정용 필터 예: `{ id: "hrtf", name: "HRTF", type: "PK", freq: 8000, q: 2, min: -3, max: 3, step: 0.1 }`. 범위는 슬라이더에만 적용되므로 `FILTER_PRESET`과 `INITIAL_TARGET_FILTERS`의 값은 이 범위 안으로 맞추세요.
    - 범위는 0을 포함해야 합니다. 0은 필터가 아무 작용도 하지 않는 값이자 새로 추가한 필터의 시작값입니다: `min`은 0 이하, `max`는 0 이상.
    - `step`은 0.001 이상, `max - min` 이하여야 하고 `min`과 `max`를 모두 나누어떨어지게 해야 슬라이더가 0과 양 끝에 놓일 수 있습니다. `step`을 생략하면 기본값이 범위에 맞을 때는 기본값을, 아니면 0.1, 0.01, 0.001 중 맞는 값을 씁니다.
    - 이 규칙에 어긋나는 항목은 무시되고 기본값이 쓰이며, 브라우저 콘솔에 해당 필터 이름과 함께 경고가 표시됩니다.
  - 앱이 쓸 수 없는 필터는 건너뛰며, 브라우저 콘솔에 그 필터를 `id`로, `id`가 없으면 목록에서의 순서로 밝힌 경고가 표시됩니다. `id`나 `name`이 없거나, `type`이 다르거나, `id`가 이미 쓰였거나, `freq`나 `q`가 0보다 큰 숫자가 아닌 `LSQ`, `HSQ`, `PK` 필터가 그렇습니다. 쉘프나 피크는 둘 다 있어야 곡선에 반영되므로, 없으면 슬라이더를 움직여도 아무것도 바뀌지 않기 때문입니다. 건너뛴 필터는 `FILTER_PRESET`과 `INITIAL_TARGET_FILTERS`에서도 빠집니다.
- `FILTER_PRESET` — 드롭다운에서 고를 수 있는 필터 프리셋 구성.
  - `name` — 프리셋 표시 이름
  - `filter` — 필터 ID와 게인 값을 매핑한 객체
- `INITIAL_TARGET_FILTERS` — 페이지 첫 로드 시 자동으로 적용할 필터.
  - `name` — 필터를 적용할 타겟 이름
  - `filter` — 필터 ID와 게인 값을 매핑한 객체

### `CROSS_SITE_SEARCH`

```javascript
CROSS_SITE_SEARCH: {
  ENABLED: true,
  INDEX_URLS: [],
},
```

방문자가 검색창에서 다른 측정 데이터베이스까지 함께 검색할 수 있게 합니다. squig.link가 아니어도 어떤 호스팅 환경에서든 동작합니다. [크로스 사이트 검색](../features/cross-site-search.mdx)을 참고하세요.

- `ENABLED` — 크로스 사이트 기기 검색 활성화.
- `INDEX_URLS` — 시도할 인덱스 문서 목록(순서대로). 비워 두면 공식 [GraphAggregator](https://github.com/HarutoHiroki/GraphAggregator) 인덱스와 GitHub Pages 미러를 사용합니다. 같은 스키마를 따르는 인덱스를 직접 호스팅한다면 그 URL을 지정하세요.

### `SITE_SELECTOR`

```javascript
SITE_SELECTOR: {
  ENABLED: 'auto',
  INDEX_URLS: [],
},
```

상단 바에 다른 사이트의 측정 데이터베이스로 이동할 수 있는 드롭다운을 추가합니다. squig.link가 아니어도 어떤 호스팅 환경에서든 동작합니다. [사이트 선택기](../features/site-selector.mdx)를 참고하세요.

- `ENABLED` — `'auto'`는 이 사이트가 공유 인덱스에 등록되어 있거나([graphaggregator.harutohiroki.com](https://graphaggregator.harutohiroki.com/)에서 등록) squig.link에서 호스팅될 때만 선택기를 표시합니다. `true`는 항상 표시하고, `false`는 표시하지 않으며 인덱스를 받아오지도 않습니다.
- `INDEX_URLS` — 시도할 디렉터리 문서 목록(순서대로). 비워 두면 공식 [GAA](https://github.com/potatosalad775/GAA) 인덱스를 사용합니다. 같은 스키마를 따르는 문서를 직접 호스팅한다면 그 URL을 지정하세요.

### `DOWNLOAD`

```javascript
DOWNLOAD: {
  ENABLED: true,
},
```

그래프 별 다운로드 버튼을 추가합니다. 스무딩, 정규화, 타겟 조정, 파라메트릭 EQ가 모두 적용된 상태 그대로의 곡선을 내보냅니다. 탭으로 구분된 `Frequency` / `dB`가 표시된 채널 별로 `.txt` 파일(`Name Suffix L.txt`, `Name Suffix R.txt`, …)에 저장되며, 파일이 둘 이상이면 하나의 `.zip`으로 묶입니다.

[샘플 세트](./manage-data.mdx#sample-sets)는 먼저 범위를 묻습니다. **평균만**은 평균 곡선을, **모든 샘플**은 같은 채널의 모든 측정값을 함께 내보냅니다(`Name Suffix - Sample 1 L.txt`, 측정값에 라벨이 있으면 `Sample 1` 대신 라벨).

- `ENABLED`: 다운로드 버튼을 표시합니다. 기본적으로 비활성화되어 있습니다.

### `EQUALIZER`

```javascript
EQUALIZER: {
  AUTOEQ_DEFAULT_BAND_COUNT: 8,
  EQCAPS_URL: 'https://potatosalad775.github.io/eqcaps/v1/',
},
```

이퀄라이저 패널의 기본값입니다. [이퀄라이저](../features/equalizer.mdx)를 참고하세요.

- `AUTOEQ_DEFAULT_BAND_COUNT` — 필터 목록이 비어 있을 때 **AutoEQ 실행**이 생성할 필터 밴드 수입니다. 기본값은 `8`입니다. 목록에 밴드가 하나라도 있으면 그 개수가 우선하므로, 사용자는 실행 전에 밴드를 추가하거나 제거해 원하는 개수를 직접 정할 수 있습니다. `1` 미만의 값은 무시되며, 활성화된 EQ 제약 조건의 밴드 상한도 그대로 적용됩니다. 5밴드 기기가 연결되어 있다면 5개가 생성됩니다.
- `EQCAPS_URL` — [하드웨어 EQ](../features/device-peq.mdx)와 [EQ 제약 조건](../features/equalizer.mdx#eq-constraints) 선택 창이 기기·앱의 EQ 제약 조건을 읽어오는 곳으로, [eqcaps](https://github.com/potatosalad775/eqcaps) `/v1/` 채널의 사본입니다. 기본값은 GitHub Pages의 공식 채널이며, 미러나 직접 호스팅한 사본을 쓸 때 지정합니다. 이 URL은 CORS와 함께 `index.json`과 `profiles/`를 제공해야 합니다. 접근할 수 없어도 Built-in 제약 조건은 동작하고, 알려진 제조사의 기기도 연결됩니다.
- `FILTERS` — 사이트 필터. 아래에서 설명합니다. 기본값은 없습니다.

#### `FILTERS`

```javascript
EQUALIZER: {
  FILTERS: [
    { id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707,
      description: "105 Hz 로우 쉘프.", min: -6, max: 12 },
    { id: "ear", name: "Ear gain", type: "PK", freq: 2750, q: 1, min: -6, max: 6, step: 0.1 },
  ],
},
```

사이트 필터는 방문자가 자신의 EQ에 넣을 수 있도록 관리자가 이름을 붙여 정의하는 필터입니다. `FILTERS`를 설정하면 이퀄라이저의 **추가** 버튼 옆에 화살표가 생기고, 이 화살표가 메뉴를 엽니다. 메뉴에서는 **피크**, **로우쉘프**, **하이쉘프** 밴드를 고르거나, 그 아래 **사이트 필터**에서 관리자가 정한 필터를 고릅니다. **추가** 자체는 바로 피크 밴드를 추가합니다. 기본값처럼 설정하지 않으면 화살표도 메뉴도 없습니다.

사이트 필터는 `type`, `freq`, `q` 그대로 양쪽 귀에 적용되는 밴드로, 0 dB에서 시작합니다. 방문자의 다른 밴드 위에 이름으로 표시되며, 게인만 슬라이더나 직접 입력으로 바꿀 수 있습니다. 그 밖의 모든 곳에서는 다른 밴드와 같습니다. 그래프, 오디오 플레이어, 내보내기, 기록, 공유 링크, 하드웨어 EQ가 그렇고, 하드웨어 EQ에서는 기기의 밴드 수 제한에도 포함됩니다.

각 항목은 타겟 커스터마이저 필터와 같은 필드를 가집니다.

- `id` — 필터 고유 식별자. 공유 링크에 함께 담기며, 링크를 만든 뒤 `id`, `type`, `freq`, `q`가 바뀐 필터는 그 링크를 열면 일반 밴드로 들어옵니다.
- `name` — 방문자에게 보이는 이름. 번역을 쓸 수 있습니다. [필터 이름](#filter-names) 참고.
- `type` — `LSQ`(Low Shelf), `HSQ`(High Shelf), `PK`(Peaking), `TILT` 중 하나. `TILT`는 아래에서 설명합니다.
- `freq` — 중심·코너 주파수 (Hz). 0보다 커야 합니다. `TILT`에는 주파수가 없으므로 `0`을 적거나 생략합니다.
- `q` — Q값. 0보다 커야 합니다. `TILT`에는 Q도 없습니다.
- `description` — 선택 사항. 이름 옆 정보 버튼을 누르면 표시되는 설명. 서식, 문단, 번역을 쓸 수 있습니다. [필터 설명](#filter-descriptions) 참고.
- `min`, `max`, `step` — 선택 사항. 게인의 최솟값·최댓값·간격 (dB, `TILT`는 dB/oct). 기본값과 규칙은 [타겟 커스터마이저 필터](#target_customizer)와 같습니다: -20 ~ 20, 0.5 간격 (`TILT`는 -2 ~ 2, 0.1 간격)이며, 범위는 0을 포함해야 하고 `step`은 양 끝을 나누어떨어지게 해야 합니다.

`TILT`는 곡선 전체의 기울기이며 단위는 dB/oct입니다: `{ id: "tilt", name: "Tilt", type: "TILT" }`. 타겟 커스터마이저와 마찬가지로 양수 값은 고음을 올리고 저음을 내립니다. EQ에서는 함께 움직이는 밴드 두 개, 곧 112 Hz 로우쉘프와 3550 Hz 하이쉘프로 만들어지며, 둘 다 Q는 0.35이고 1 dB/oct마다 5 dB씩 움직입니다. 20 Hz ~ 20 kHz에서 두 밴드의 합은 직선과 1 dB/oct당 약 0.4 dB 이내로 일치합니다. 방문자에게는 슬라이더 하나가 있는 항목 하나로 보입니다. 그래프, 내보내기, 기기에는 쉘프 두 개가 들어가므로, 틸트는 기기의 밴드 수 제한에서 밴드 두 개로 계산됩니다.

타겟 커스터마이저와 마찬가지로, `id`나 `name`이 없거나, `type`이 다르거나, `freq`나 `q`가 0보다 큰 숫자가 아니거나, `id`가 이미 쓰인 항목은 건너뜁니다. 규칙에 어긋나는 `min`, `max`, `step`은 기본값으로 돌아갑니다. `step`은 `min: -0.7`, `max: 0.7`처럼 기본값 0.5가 범위에 맞지 않으면 0.1, 0.01, 0.001 중 맞는 값이 대신 쓰입니다. 두 경우 모두 브라우저 콘솔에 필터의 `id`와 함께, `id`가 없으면 목록에서의 순서와 함께 한 번 경고가 표시됩니다.

:::tip[하나의 목록을 두 곳에서]
`config.js`는 일반 JavaScript이므로, 타겟 커스터마이저에도 같은 필터를 제공하려면 `const CONFIG` 위에 목록을 한 번 선언하고 두 곳에서 쓰면 됩니다. 공유 목록에 `TILT`를 넣어도 됩니다. 아래 예시에서는 타겟 커스터마이저에만 있습니다.

```javascript
const SITE_FILTERS = [
  { id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707 },
  { id: "ear", name: "Ear gain", type: "PK", freq: 2750, q: 1 },
];

const CONFIG = {
  // ...
  TARGET_CUSTOMIZER: {
    CUSTOMIZABLE_TARGETS: ["KEMAR DF (KB006x) Target"],
    FILTERS: [
      { id: "tilt", name: "Tilt", type: "TILT", freq: 0, q: 0 },
      ...SITE_FILTERS, // 여기서는 점 세 개가 꼭 필요합니다
    ],
  },
  EQUALIZER: {
    FILTERS: SITE_FILTERS, // 여기는 점 없이
  },
  // ...
};
```

`...SITE_FILTERS`의 점 세 개는 생략 표시가 아니라 코드의 일부입니다. 공유 목록의 필터를 하나씩 꺼내 바깥 `[ ]` 안에 넣어 줍니다. 점을 빼면 목록 전체가 잘못된 항목 하나로 들어가 건너뛰어지므로, 타겟 커스터마이저에서 추가할 수 있는 필터는 Tilt만 남습니다.

`FILTERS`와 `SITE_FILTERS`는 방문자가 추가할 수 있는 필터의 목록이지, 화면에 보이는 슬라이더가 아닙니다. 타겟에 처음부터 슬라이더가 놓이는 필터는 `INITIAL_TARGET_FILTERS`에 적은 것뿐입니다. 이 예시처럼 적지 않으면 슬라이더 없이 시작하고, Tilt, Bass, Ear gain은 필터 추가 목록에서 고를 수 있습니다.
:::

#### 필터 이름 \{#filter-names\}

```javascript
{ id: "bass", name: { default: "Bass", i18n: { ko: "저음" } }, type: "LSQ", freq: 105, q: 0.707 },
```

`TARGET_CUSTOMIZER.FILTERS`와 `EQUALIZER.FILTERS` 모두, 필터의 `name`에는 모든 언어에서 쓸 텍스트 하나를 적거나, `{ default: "…", i18n: { ko: "…" } }`로 언어별 텍스트를 적습니다. 방문자는 자기 언어의 이름을, 없으면 `default`를 봅니다. `i18n`의 키는 `LANGUAGE.LANGUAGE_LIST`의 언어 코드입니다.

그래프의 텍스트는 번역되지 않습니다. 그래프의 커브 레이블과 틸트 핸들, 그리고 선택 목록에서 조정한 타겟 아래에 나오는 줄에는 항상 `default`가 표시되므로, `default`에는 영어 이름을 적으세요. 번역한 이름에 `default`가 없으면 이름이 없는 것으로 보고 그 필터를 건너뜁니다.

#### 필터 설명 \{#filter-descriptions\}

```javascript
{ id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707,
  description: {
    default: "Low shelf at <b>105 Hz</b>.\nSee <a href='https://example.com/bass'>how to set it</a>.",
    i18n: { ko: "<b>105 Hz</b> 로우 쉘프.\n<a href='https://example.com/ko/bass'>설정 방법</a>을 참고하세요." },
  } },
```

`TARGET_CUSTOMIZER.FILTERS`와 `EQUALIZER.FILTERS` 모두, 필터의 `description`에는 한 줄짜리 일반 텍스트 이상을 쓸 수 있습니다.

- **서식과 링크**: `phone_book.json`의 기기 설명과 같은 인라인 HTML을 씁니다. `<b>`, `<i>`, `<code>`, 링크를 거는 `<a>` 등입니다. 그 밖의 마크업은 제거되고, 링크는 새 탭에서 열립니다. 텍스트는 HTML로 읽히므로, 태그가 아닌 `<`는 `&lt;`로 적으세요. 쓸 수 있는 태그와 규칙은 [서식 있는 설명](./manage-data.mdx#rich-descriptions)을 참고하세요.
- **문단**: 줄바꿈(`\n`)마다 새 문단이 시작됩니다. 문단 안에서 줄만 바꾸려면 `<br>`을 쓰세요.
- **언어**: 텍스트 자리에 `{ default: "…", i18n: { ko: "…" } }`를 적습니다. 방문자는 자기 언어의 텍스트를, 없으면 `default`를 봅니다. `i18n`의 키는 `LANGUAGE.LANGUAGE_LIST`의 언어 코드입니다.

### `UNIPEQ_LINK`

```javascript
UNIPEQ_LINK: {
  ENABLE: true,
  SERVER: 'https://link.unipeq.com',
},
```

이퀄라이저 패널의 **uniPEQ와 연결** 섹션입니다. [uniPEQ 연결](../features/unipeq-link.mdx)을 참고하세요. 섹션 전체를 생략하면 위 블록과 같습니다. 즉 연결 기능이 켜지고 uniPEQ의 공식 서버를 사용합니다.

- `ENABLE` — `false`로 설정하면 섹션을 숨깁니다.
- `SERVER` — 연결에 필요한 시그널링 서버 주소로, [uniPEQ_link](https://github.com/potatosalad775/uniPEQ_link) Worker입니다. 두 앱을 서로 소개하는 역할만 하며, 실제 EQ 데이터는 두 앱 사이를 직접 오갑니다. 자체 서버를 사용해도 QR 코드와 **uniPEQ 열기**는 동작합니다. 다만 uniPEQ에 입력한 코드는 uniPEQ의 서버에서 찾기 때문에 자체 서버의 연결을 찾지 못하며(패널의 코드 옆에 이 안내가 표시됩니다), uniPEQ의 App Link는 `link.unipeq.com`에 대해서만 검증되어 있으므로 QR 코드는 uniPEQ 대신 서버의 웹 페이지를 먼저 엽니다.

연결은 `SERVER`로 WebSocket을, 상대 앱으로 WebRTC 연결을 엽니다. `Content-Security-Policy`를 사용하는 사이트는 `connect-src`에 `SERVER`(와 그 `wss:` 형태)를 허용해야 합니다.

### `SQUIGLINK`

```javascript
SQUIGLINK: {
  ENABLED: true,
  ANALYTICS_MEASUREMENT_IDS: [],
  ANALYTICS_SITE: "",
  LOG_ANALYTICS: true,
  ENABLE_ANALYTICS: true,
  ANALYTICS_CONSENT: "granted",
  ENABLE_CROSS_SITE_SEARCH: true,
  ENABLE_SPONSOR: true,
},
```

squig.link 연동을 설정합니다. `*.squig.link` 도메인에서 호스팅될 때만 활성화됩니다.

- `ENABLED` — squig.link 연동의 마스터 토글.
- `ANALYTICS_MEASUREMENT_IDS` — 선택 사항. 추가로 보고할 본인 소유의 ID: GA4 측정 ID(`"G-…"`) 또는 Tag Manager 컨테이너(`"GTM-…"`). squig.link의 컨테이너는 내장되어 있으므로, 자체 통계를 따로 보지 않는다면 비워 두세요.
- `ANALYTICS_SITE` — squig.link 통계에 표시될 사이트 이름.
- `LOG_ANALYTICS` — 분석 이벤트를 브라우저 콘솔에 기록할지 여부.
- `ENABLE_ANALYTICS` — 분석의 마스터 토글. squig.link 컨테이너도 포함합니다.
- `ANALYTICS_CONSENT` — 방문자가 기타 패널의 **사용 통계** 스위치로 선택하기 전까지, Google [Consent Mode](https://developers.google.com/tag-platform/security/guides/consent)가 어떤 상태에서 시작할지 정합니다. `"granted"`(기본값)는 기존처럼 측정합니다. `"denied"`는 분석 쿠키를 저장하지 않고, 방문자가 스위치를 켜기 전까지 쿠키 없는 핑만 보냅니다. [squig.link 연동](../features/squiglink-integration.mdx#analytics-and-consent)을 참고하세요.
- `ENABLE_CROSS_SITE_SEARCH` — **더 이상 사용하지 않습니다.** `CROSS_SITE_SEARCH.ENABLED`를 사용하세요. 해당 섹션이 없는 기존 설정 파일을 위해 대체값으로만 읽습니다.
- `ENABLE_SPONSOR` — 스폰서 배너와 쇼핑 링크 활성화.

### `DESCRIPTION`

```javascript
DESCRIPTION: [
  //{ TYPE: "TEXT", CONTENT: "Every measurements are done by using IEC 60318-4 (711) Ear Simulator." },
  { TYPE: "HTML", CONTENT: "<p>Every measurements are done by using IEC 60318-4 (711) Ear Simulator.</p>" },
],
```

기타(Misc) 패널의 '설명' 영역에 텍스트 / 이미지 / HTML 요소를 추가합니다.
여러 개의 설명을 동시에 추가할 수 있습니다. 각 설명은 `{}` 객체로 구분됩니다.

- `TYPE` : 내용의 타입을 지정합니다.
  - `TEXT`로 설정하면 텍스트 형식으로 표시됩니다.
  - `IMAGE`로 설정하면 이미지 형식으로 표시됩니다.
  - `HTML`로 설정하면 HTML 형식으로 표시됩니다.
- `CONTENT` : 내용을 설정합니다.
  - `TYPE`이 `TEXT`인 경우, 텍스트 문자열을 설정합니다.
  - `TYPE`이 `IMAGE`인 경우, 이미지 파일 경로를 설정합니다.
  - `TYPE`이 `HTML`인 경우, HTML 형식의 내용을 설정합니다.

:::tip[다국어 지원]
`DESCRIPTION`은 다국어 구성을 지원합니다. 자세한 내용은 아래 [다국어 지원](#multilingual-support-configjs) 항목을 참고하세요.
:::

## 다국어 지원 (`config.js`) \{#multilingual-support-configjs\}

`config.js`의 일부 항목은 영어 외 다른 언어로도 작성할 수 있습니다.

- 다국어 지원을 켜려면 `config.js`의 `LANGUAGE` 항목부터 수정합니다.
- 다국어 구성을 지원하는 항목은 다음과 같습니다.
  - `TARGET_MANIFEST`
  - `TOPBAR` → `LINK_LIST`
  - `TOPBAR` → `TITLE` → `ALT` (단일 텍스트이며 `{ default: "…", i18n: { ko: "…" } }` 형식으로 작성합니다)
  - `DESCRIPTION`
  - `TARGET_CUSTOMIZER` → `FILTERS`, `EQUALIZER` → `FILTERS` → `name`, `description` (각각 단일 텍스트이며 [필터 이름](#filter-names), [필터 설명](#filter-descriptions) 참고)

```javascript
// Example: TOPBAR.LINK_LIST with multilingual support
TOPBAR: {
  LINK_LIST: {
    default: [
      { TITLE: "Google", URL: "https://www.google.com" },
      { TITLE: "Github", URL: "https://www.github.com" },
    ],
    i18n: {
      ko: [
        { TITLE: "구글", URL: "https://www.google.com" },
        { TITLE: "깃허브", URL: "https://www.github.com" },
      ]
    }
  },
},
```

다국어 항목은 기본 언어(영어)로 작성한 객체는 `default` 필드에, 다른 언어로 작성한 객체는 `i18n` 필드에 둡니다.

- `i18n` 필드 안의 키는 `LANGUAGE.LANGUAGE_LIST`에 등록된 언어 코드와 일치해야 합니다.
- `i18n`에 없는 언어나, 값이 `null`이거나 비어 있거나 `default`와 다른 종류의 값인 언어에는 `default`가 표시됩니다.
- 다국어 지원이 필요 없다면 `default`와 `i18n` 래퍼 없이 평면 배열 형식만 써도 됩니다.
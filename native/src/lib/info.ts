// The short brand cards on Home (tap → a sheet with the full text). Same words as the website.

import { deliverySteps } from "@shared/site";
import { sharedPoints } from "@shared/products";

export type Info = { id: string; title: string; teaser: string; body: string[] };

export const INFO: Info[] = [
  {
    id: "why",
    title: "ليش ÉLUE؟",
    teaser: "سعرات محسوبة، بلا سكر مضاف",
    body: [
      "بدأت قصة الترافل بفرنسا قبل أكثر من 100 سنة، وانتشرت بسبب قوامها اللي يذوب بالفم.",
      "وبـ ÉLUE عدنا تعريف هاي اللذّة على طريقتنا، فجمعنا الطعم الغني والقوام الكريمي مع السعرات المحسوبة.",
      ...sharedPoints.map((p) => `• ${p}`),
    ],
  },
  {
    id: "fridge",
    title: "مكانها الثلاجة",
    teaser: "ليش الترافل يتلف برّا الثلاجة؟",
    body: [
      "لأن ما بيه سكر مضاف، ولا دهون، ولا مواد حافظة، وهي نفسها الأشياء اللي تخلّي الأكل يصمد برّا الثلاجة.",
      "أول ما يوصلكم الطلب، حطّوه بالبراد.",
    ],
  },
  {
    id: "delivery",
    title: "شلون يوصلكم طلبكم",
    teaser: "من الطلب لباب البيت",
    body: deliverySteps.map((s, i) => `${i + 1}. ${s.title}: ${s.text}`),
  },
];

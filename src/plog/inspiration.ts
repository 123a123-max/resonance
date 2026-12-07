// 本地灵感库：不依赖外部服务，根据成员、日期和素材数量生成候选标题/文案。
// 之后接入真实模型时，只需把 suggest* 换成接口返回即可。

type Member = { nickname: string };
type Slot = { caption?: string; memberName?: string; kind?: string };

function pick<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

export function suggestTitles(members: Member[], date: string, hasVideo: boolean): string[] {
  const names = members.map((m) => m.nickname).filter(Boolean);
  const count = Math.max(1, names.length);
  const who = count === 1 ? names[0] : count === 2 ? `${names[0]}和${names[1]}` : `${count}个人的`;
  const md = date.slice(5).replace('-', '月') + '日';
  const pool = hasVideo
    ? [
        `${who}的这一天`,
        `${md} · 会动的记忆`,
        `把今天放给你看`,
        `${who}的 5 秒片段`,
        `今天，按顺序播放`,
        `一起过完的 ${md}`,
        `碎片成片`,
      ]
    : [
        `${who}的一天`,
        `${md}的拼贴`,
        `把日子贴起来`,
        `今天值得留一页`,
        `${who}的日常切片`,
        `一张纸装下今天`,
        `生活碎片的合集`,
      ];
  const picked = pick(pool, 4);
  if (count > 1 && names[0]) picked.push(`${names[0]}视角的今天`);
  return [...new Set(picked)].slice(0, 4);
}

export function suggestCopies(slots: Slot[], members: Member[], date: string): string[] {
  const count = slots.length;
  const photos = slots.filter((s) => s.kind !== 'video').length;
  const videos = slots.filter((s) => s.kind === 'video').length;
  const names = members.map((m) => m.nickname).filter(Boolean);
  const who = names.length > 2 ? `${names.length}个人` : names.join('和') || '我们';
  const captions = slots.map((s) => (s.caption || '').trim()).filter((x) => x.length > 1);

  const pool = [
    `${who}的${date.slice(5).replace('-', '/')}：${count} 个片刻，慢慢看。`,
    photos && videos
      ? `${photos} 张照片、${videos} 段视频，拼成今天的形状。`
      : photos
        ? `${photos} 张照片，把今天留在一页纸上。`
        : `${videos} 段视频，按顺序播放今天。`,
    '没什么大事发生，但这些小事值得记住。',
    '把普通的一天，过成以后会想念的一天。',
    '今天的风、光和你们，都收进这一页。',
    captions.length ? `“${captions[0].slice(0, 18)}”——今天最想记住的一句。` : '日子很轻，记忆很重。',
  ];

  return pick(pool, 4);
}

import { TOPIC_UNITS } from './content';
import { db, kvGet, kvSet, markActive } from './db';
import type { Dialogue, Unit } from './types';

export type Round = { unit: Unit; scene: Dialogue; image: string; task?: string };
export const SCENES: Round[] = TOPIC_UNITS.flatMap((unit) => unit.dialogues.map((scene) => ({ unit, scene, image: scene.id })));
function challenge(image: string, title: string, task: string, dialogue: [number, string, string][]): Round {
  const base = SCENES.find((x) => x.image === image)!;
  const partner = Object.keys(base.scene.cast)[0];
  return {
    ...base,
    task,
    scene: { ...base.scene, id: 'check-' + image, title, lines: dialogue.map(([me, ko, ru]) => ({ who: me ? 'me' : partner, ko, ru })) },
  };
}

// В проверках меняются детали. Все звуковые файлы уже входят в курс.
export const CHECKS: Round[] = [
  challenge('t4d1', 'Заказать напиток', 'Закажите один горячий латте. Скажите, что останетесь в кафе.', [
    [0, '어서 오세요. 주문하시겠어요?', 'Добро пожаловать. Будете заказывать?'],
    [1, '따뜻한 라떼 한 잔 주세요.', 'Попросите один горячий латте.'],
    [0, '드시고 가세요?', 'Будете пить здесь?'],
    [1, '먹고 갈게요', 'Скажите, что останетесь здесь.'],
    [0, '네, 알겠습니다.', 'Хорошо, понял.'],
    [1, '감사합니다.', 'Поблагодарите бариста.'],
  ]),
  challenge('t3d1', 'Сделать покупку', 'Купите два кимпаба. Попросите пакет и откажитесь от чека.', [
    [0, '어서 오세요.', 'Добро пожаловать.'],
    [1, '김밥 두 개 주세요.', 'Попросите два кимпаба.'],
    [0, '네. 봉투 필요하세요?', 'Хорошо. Вам нужен пакет?'],
    [1, '네, 주세요.', 'Примите предложение.'],
    [0, '영수증 드릴까요?', 'Чек нужен?'],
    [1, '아니요, 괜찮아요.', 'Вежливо откажитесь.'],
  ]),
  challenge('t5d2', 'Объясниться в такси', 'Назовите водителю пункт назначения — аэропорт. Узнайте время в пути.', [
    [0, '어서 오세요. 어디로 가세요?', 'Здравствуйте. Куда едем?'],
    [1, '공항으로 가 주세요.', 'Попросите отвезти вас в аэропорт.'],
    [0, '네, 알겠습니다.', 'Хорошо, понял.'],
    [1, '기사님, 얼마나 걸려요?', 'Спросите водителя, сколько ехать.'],
    [0, '삼십 분쯤 걸려요.', 'Около получаса.'],
    [1, '감사합니다.', 'Поблагодарите водителя.'],
  ]),
  challenge('t6d1', 'Уточнить дорогу', 'Найдите ближайший магазин у дома. Уточните, далеко ли идти.', [
    [1, '이 근처에 편의점 있어요?', 'Спросите, есть ли поблизости магазин у дома.'],
    [0, '쭉 가세요. 편의점이 나와요.', 'Идите прямо, увидите магазин.'],
    [1, '여기에서 멀어요?', 'Спросите, далеко ли это отсюда.'],
    [0, '아니요, 가까워요. 걸어서 오 분쯤 걸려요.', 'Нет, близко. Пешком около пяти минут.'],
    [1, '감사합니다.', 'Поблагодарите за помощь.'],
  ]),
];
export const ROUNDS = [...SCENES, ...CHECKS];
export type Mode = 'guide' | 'memory' | 'headphones';
export type Rating = 'assisted' | 'alone';
export type Skills = Record<string, { rating: Rating; date: number }>;
export const SKILLS = 'practice.skills.v1';
export const skillFor = (skills: Skills | undefined, id: string) => skills?.[id]?.rating;
export function recordSkill(id: string, rating: Rating, now = Date.now()) {
  return db.transaction('rw', db.kv, async () => {
    const skills = await kvGet<Skills>(SKILLS, {});
    await kvSet(SKILLS, { ...skills, [id]: { rating, date: now } });
    await markActive(now);
  });
}
export const waitForLine = (ko: string, rate: number) => Math.min(15000, Math.max(3200, (1800 + ko.length * 285) / rate));

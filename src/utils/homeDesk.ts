import { chicagoCalendarDate } from '../components/IndiaTrip';
import { localDateKey } from '../data/qotdQuestions';
import { currentWeekRange, weekKeyForDate } from './qotdDates';

export type MoodId = 'low' | 'meh' | 'ok' | 'good' | 'great';

export interface Habit { id: string; name: string }
export interface DeskGoal { text: string; progress: number; done: boolean }
export interface DeskCountdown { label: string; date: string }
export interface HomeDeskData {
  habits: Habit[];
  /** How many of the seven dots are filled for that habit on that date. */
  checks: Record<string, Record<string, number>>;
  moods: Record<string, MoodId>;
  countdown: DeskCountdown;
  goals: Record<string, DeskGoal>;
  gratitude: Record<string, string>;
  reading: string;
  listening: string;
}

export const DEFAULT_HABITS: Habit[] = [
  { id: 'water', name: 'Water' },
  { id: 'stretch', name: 'Stretch' },
  { id: 'read', name: 'Read' }
];

export const DEFAULT_COUNTDOWN: DeskCountdown = { label: 'New Year 2027', date: '2027-01-01' };

export const HABIT_DOTS = 7;

/** Tap fills every dot up to the one Mit chose. Tapping that same dot again clears the row. */
export function habitLevelAfterTap(current: number, dot: number): number {
  if (dot < 1 || dot > HABIT_DOTS) return current;
  return current === dot ? 0 : dot;
}

const DAILY_GOALS = [
  'Drink a full bottle of water.',
  'Stretch for five quiet minutes.',
  'Read ten pages of something you like.',
  'Take a ten-minute walk outside.',
  'Eat one unrushed meal.',
  'Step away from the phone for an hour.',
  'Write down one thing that went well.',
  'Tidy a single surface.',
  'Go to bed on time tonight.',
  'Send a short note to someone you like.',
  'Stand up and move once each hour.',
  'Prepare tomorrow’s bag before the evening.',
  'Spend ten minutes in daylight.',
  'Cook one simple thing at home.',
  'Leave the desk for a real break.',
  'Name one task and finish just that.'
];

export const READING_PLACEHOLDER = 'Atomic Habits by James Clear';
export const LISTENING_PLACEHOLDER = 'Huberman Lab';
export const GRATITUDE_PLACEHOLDER = 'a warm meal and a little quiet';

export function goalForDate(dateKey: string): string {
  return pickByDate(DAILY_GOALS, dateKey);
}

export const MOODS: Array<{ id: MoodId; emoji: string; label: string }> = [
  { id: 'low', emoji: '🌧️', label: 'low' },
  { id: 'meh', emoji: '☁️', label: 'meh' },
  { id: 'ok', emoji: '🌤️', label: 'okay' },
  { id: 'good', emoji: '☀️', label: 'good' },
  { id: 'great', emoji: '✨', label: 'great' }
];

const AFFIRMATIONS = [
  'I show up, even on slow days.',
  'Rest is part of how I get stronger.',
  'I can begin again this afternoon.',
  'My pace is allowed to be quiet.',
  'I keep the promises I make to myself.',
  'Small care still counts.',
  'I am learning, not late.',
  'My body is on my side.',
  'I can do the next kind thing.',
  'Today only asks for one honest effort.',
  'I leave room for joy.',
  'I am steadier than I feel.',
  'I drink water and take the walk.',
  'I speak to myself like a friend.',
  'Done is enough for today.',
  'I can ask for help and stay proud.',
  'My attention is a gift I can aim.',
  'I am allowed to enjoy the easy parts.',
  'I trust the work I already did.',
  'I choose the gentler next step.',
  'I am here, and that is a start.',
  'I protect my sleep like it matters.',
  'I can be ambitious and kind.',
  'The day does not have to be perfect.',
  'I notice what went right.',
  'I move, then I rest.',
  'I am building a life I recognize.',
  'I keep going without rushing.',
  'I can put the phone down.',
  'I am grateful and still growing.'
];

const FACTS = [
  'Honey can stay edible for centuries; sealed honey from ancient Egyptian tombs has been found unspoiled.',
  'An octopus has three hearts, and two of them stop while it swims.',
  'A day on Venus is longer than a Venus year.',
  'Bananas are botanically berries. Strawberries are not.',
  'The iron in the Eiffel Tower expands in summer, and the tower can grow by around 15 centimeters.',
  'Teaching at Oxford began in the late 11th century, before the Aztec Empire was founded.',
  'Sharks appear in the fossil record before trees do.',
  'The Pacific Ocean covers more area than all of Earth’s land combined.',
  'Adult humans usually have 206 bones. Babies start with more, and many fuse.',
  'A lightning bolt is hotter than the surface of the Sun.',
  'The Great Wall of China is not visible from the Moon with the naked eye.',
  'Octopus blood is blue because it carries oxygen with copper-based hemocyanin.',
  'The Anglo-Zanzibar War of 1896 lasted about 38 minutes.',
  'Venus is the hottest planet in the solar system, hotter than Mercury.',
  'Sound travels roughly four times faster in water than in air.',
  'The Moon drifts a few centimeters farther from Earth each year.',
  'Antarctica is the largest desert on Earth because it gets so little precipitation.',
  'Honeybees can learn to recognize individual human faces.',
  'A blue whale’s heart is about the size of a small car.',
  'Scotland’s national animal is the unicorn.',
  'There are more trees on Earth than stars in the Milky Way.',
  'Cleopatra lived closer in time to the Moon landing than to the building of the Great Pyramid.',
  'Wombat droppings are cube-shaped.',
  'A group of flamingos is called a flamboyance.',
  'Mount Everest is still rising by a few millimeters a year as the Himalayas grow.',
  'The Amazon once flowed west, toward the Pacific, before the Andes rose.',
  'Water can boil and freeze at once at its triple point.',
  'Hot water can freeze faster than cold water in some conditions. That is the Mpemba effect.',
  'Earth’s deepest known point, Challenger Deep, is deeper than Everest is tall.',
  'A day on Mercury lasts about 59 Earth days.'
];

export interface WeekRecipe { name: string; line: string; emoji: string }

const RECIPES: WeekRecipe[] = [
  { name: 'Khichdi', line: 'Rice and moong dal with ginger, turmeric, and ghee.', emoji: '🍚' },
  { name: 'Dal tadka', line: 'Lentils finished with cumin, garlic, and chili in hot oil.', emoji: '🍲' },
  { name: 'Aloo gobi', line: 'Potato and cauliflower with turmeric and cumin.', emoji: '🥘' },
  { name: 'Chana masala', line: 'Chickpeas in a tomato-onion masala.', emoji: '🫘' },
  { name: 'Egg bhurji', line: 'Scrambled eggs with onion, tomato, and chili, plus toast.', emoji: '🍳' },
  { name: 'Lemon rice', line: 'Leftover rice with lemon, peanuts, curry leaves, and mustard seed.', emoji: '🍋' },
  { name: 'Rajma', line: 'Kidney beans simmered with tomato and warm spices.', emoji: '🍛' },
  { name: 'Vegetable upma', line: 'Savory semolina with mustard seed, curry leaf, and peas.', emoji: '🥣' },
  { name: 'Tomato soup', line: 'A simple pot of tomato soup beside a grilled cheese.', emoji: '🍅' },
  { name: 'Yogurt rice', line: 'Cool rice and yogurt with cucumber and a tempering.', emoji: '🥛' },
  { name: 'Paneer bhurji', line: 'Crumpled paneer cooked with onion, tomato, and turmeric.', emoji: '🧀' },
  { name: 'Banana oats', line: 'Oats, banana, cinnamon, and a spoon of peanut butter.', emoji: '🍌' }
];

export function emptyHomeDesk(): HomeDeskData {
  return {
    habits: DEFAULT_HABITS.map(habit => ({ ...habit })),
    checks: {},
    moods: {},
    countdown: { ...DEFAULT_COUNTDOWN },
    goals: {},
    gratitude: {},
    reading: '',
    listening: ''
  };
}

export function normalizeHomeDesk(value: unknown): HomeDeskData {
  const base = emptyHomeDesk();
  if (!value || typeof value !== 'object') return base;
  const raw = value as Record<string, unknown>;
  const habits = Array.isArray(raw.habits) ? raw.habits.map(readHabit).filter((habit): habit is Habit => Boolean(habit)) : [];
  return {
    habits: habits.length ? habits.slice(0, 3) : base.habits,
    checks: readChecks(raw.checks),
    moods: readMoods(raw.moods),
    countdown: readCountdown(raw.countdown),
    goals: readGoals(raw.goals),
    gratitude: readStrings(raw.gratitude, 200),
    reading: clip(raw.reading, 80),
    listening: clip(raw.listening, 80)
  };
}

export function weekDateKeys(today = new Date()): string[] {
  const { start } = currentWeekRange(today);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return localDateKey(date);
  });
}

export function pickByDate<T>(items: readonly T[], dateKey: string): T {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i += 1) hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  return items[hash % items.length];
}

export function affirmationForDate(dateKey: string): string {
  return pickByDate(AFFIRMATIONS, dateKey);
}

export function factForDate(dateKey: string): string {
  return pickByDate(FACTS, dateKey);
}

export function recipeForDate(date = new Date()): WeekRecipe {
  const key = weekKeyForDate(date);
  const week = Number(key.slice(-2)) || 1;
  return RECIPES[(week - 1) % RECIPES.length];
}

export function daysUntilChicagoDate(target: string, now = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) return null;
  const today = chicagoCalendarDate(now);
  const [year, month, day] = target.split('-').map(Number);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const targetUtc = Date.UTC(year, month - 1, day);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function countdownFill(daysRemaining: number): number {
  if (daysRemaining <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - daysRemaining / 365));
}

export function isMoodId(value: string): value is MoodId {
  return MOODS.some(mood => mood.id === value);
}

function readHabit(value: unknown): Habit | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as { id?: unknown; name?: unknown };
  if (typeof row.id !== 'string' || !/^[a-z0-9-]{1,24}$/.test(row.id)) return null;
  return { id: row.id, name: clip(row.name, 24) || 'Habit' };
}

function readChecks(value: unknown): Record<string, Record<string, number>> {
  if (!value || typeof value !== 'object') return {};
  const checks: Record<string, Record<string, number>> = {};
  for (const [date, row] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !row || typeof row !== 'object') continue;
    const marks: Record<string, number> = {};
    for (const [id, on] of Object.entries(row as Record<string, unknown>)) {
      if (!/^[a-z0-9-]{1,24}$/.test(id)) continue;
      if (on === true) marks[id] = HABIT_DOTS;
      else if (typeof on === 'number' && Number.isFinite(on)) marks[id] = Math.max(0, Math.min(HABIT_DOTS, Math.round(on)));
    }
    checks[date] = marks;
  }
  return checks;
}

function readMoods(value: unknown): Record<string, MoodId> {
  if (!value || typeof value !== 'object') return {};
  const moods: Record<string, MoodId> = {};
  for (const [date, mood] of Object.entries(value as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof mood === 'string' && isMoodId(mood)) moods[date] = mood;
  }
  return moods;
}

function readCountdown(value: unknown): DeskCountdown {
  if (!value || typeof value !== 'object') return { ...DEFAULT_COUNTDOWN };
  const row = value as { label?: unknown; date?: unknown };
  const date = typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : DEFAULT_COUNTDOWN.date;
  return { label: clip(row.label, 40) || DEFAULT_COUNTDOWN.label, date };
}

function readGoals(value: unknown): Record<string, DeskGoal> {
  if (!value || typeof value !== 'object') return {};
  const goals: Record<string, DeskGoal> = {};
  for (const [date, row] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !row || typeof row !== 'object') continue;
    const goal = row as { text?: unknown; progress?: unknown; done?: unknown };
    const progress = typeof goal.progress === 'number' ? Math.max(0, Math.min(100, Math.round(goal.progress))) : 0;
    goals[date] = { text: clip(goal.text, 80), progress: goal.done === true ? 100 : progress, done: goal.done === true };
  }
  return goals;
}

function readStrings(value: unknown, max: number): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const lines: Record<string, string> = {};
  for (const [date, text] of Object.entries(value as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) lines[date] = clip(text, max);
  }
  return lines;
}

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

import './styles.css';
import { Soundscape } from './game/audio';
import { CHAPTERS, makeDailyTargets } from './game/levels';
import { clampLampToOrbit, distanceBetween, distanceOnStage, initialShadowForTarget, lampForShadow, shadowFromLamp, type Point, utcDaySeed } from './game/math';
import { resolveMovement } from './game/movement';
import { buildTimeline, sampleTimeline, shortestRuns, type Run, type SavedRun } from './game/trajectory';
import { ThreeStage, type RenderState } from './game/renderer';

type GameMode = Run['mode'];
type GameStatus = 'idle' | 'playing' | 'landed' | 'failed' | 'complete' | 'paused';

type SavedStats = {
  bestScore: number;
  bestCombo: number;
  cleared: boolean[];
  dailyKey: string;
  bestRuns: SavedRun[];
};

type ReplayState = {
  run: Run;
  recordId?: string;
  timeline: ReturnType<typeof buildTimeline>;
  frame: ReturnType<typeof sampleTimeline>;
  duration: number;
  startedAt: number;
  progress: number;
  paused: boolean;
  finished: boolean;
  previousNote: string;
  previousAction: string;
};

const STORAGE_KEY = 'shadow-borrowed-stats-v1';
const shellElement = document.querySelector<HTMLElement>('.app-shell');
const canvas = get<HTMLCanvasElement>('stage-canvas');
if (!shellElement) throw new Error('游戏外壳初始化失败');
const shell: HTMLElement = shellElement;

const dom = {
  chapterKicker: get<HTMLElement>('chapter-kicker'),
  chapterSubtitle: get<HTMLElement>('chapter-subtitle'),
  score: get<HTMLElement>('score-value'),
  bestScore: get<HTMLElement>('best-score'),
  bestCombo: get<HTMLElement>('best-combo'),
  chaptersCleared: get<HTMLElement>('chapters-cleared'),
  dailyDate: get<HTMLElement>('daily-date'),
  combo: get<HTMLElement>('combo-value'),
  distance: get<HTMLElement>('distance-value'),
  goalEyebrow: get<HTMLElement>('goal-eyebrow'),
  goalText: get<HTMLElement>('goal-text'),
  runNote: get<HTMLElement>('run-note'),
  stageHint: get<HTMLElement>('stage-hint'),
  stageShell: get<HTMLElement>('stage-shell'),
  stageNotice: get<HTMLElement>('stage-notice'),
  stageFlash: get<HTMLElement>('stage-flash'),
  actionButton: get<HTMLButtonElement>('action-button'),
  actionLabel: get<HTMLElement>('action-label'),
  restartButton: get<HTMLButtonElement>('restart-button'),
  replayButton: get<HTMLButtonElement>('replay-button'),
  replayLabel: get<HTMLElement>('replay-label'),
  pauseButton: get<HTMLButtonElement>('pause-button'),
  soundToggle: get<HTMLButtonElement>('sound-toggle'),
  helpToggle: get<HTMLButtonElement>('help-toggle'),
  modal: get<HTMLDialogElement>('modal-dialog'),
  modalTitle: get<HTMLElement>('dialog-title'),
  modalCopy: get<HTMLElement>('dialog-copy'),
  modalAction: get<HTMLButtonElement>('dialog-action'),
  modalClose: get<HTMLButtonElement>('dialog-close'),
  toast: get<HTMLElement>('toast'),
  touchReadout: get<HTMLElement>('touch-readout'),
  rail: get<HTMLElement>('chapter-rail'),
  leaderboard: get<HTMLElement>('leaderboard-list'),
  year: get<HTMLElement>('year'),
};

const sound = new Soundscape();
let mode: GameMode = 'chapter';
let status: GameStatus = 'idle';
let chapterIndex = 0;
let targets: Point[] = [];
let targetIndex = 0;
let score = 0;
let combo = 0;
let lamp: Point = clampLampToOrbit(lampForShadow(initialShadowForTarget(CHAPTERS[0].targets[0])));
let shadow = shadowFromLamp(lamp);
let shadowHidden = false;
let trajectory: Point[] = [];
let trajectoryDistance = 0;
let trajectoryAspect = 1;
let elapsed = 0;
let dragPointer: number | null = null;
let dragPointerType: PointerEvent['pointerType'] = 'touch';
let pointerOffset: Point = { x: 0, y: 0 };
let stats = loadStats();
let replayState: ReplayState | null = null;
let stage: ThreeStage;
let lastFrame = performance.now();
let toastTimer = 0;
let noticeTimer = 0;

function get<T extends Element>(id: string): T {
  const item = document.getElementById(id);
  if (!item) throw new Error(`缺少界面元素: ${id}`);
  return item as unknown as T;
}

function loadStats(): SavedStats {
  const { key } = utcDaySeed();
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '') as Partial<SavedStats>;
    return {
      bestScore: Number(value.bestScore) || 0,
      bestCombo: Number(value.bestCombo) || 0,
      cleared: Array.from({ length: CHAPTERS.length }, (_, index) => Boolean(value.cleared?.[index])),
      dailyKey: typeof value.dailyKey === 'string' ? value.dailyKey : key,
      bestRuns: Array.isArray(value.bestRuns) ? shortestRuns(value.bestRuns.filter(isSavedRun)) : [],
    };
  } catch {
    return { bestScore: 0, bestCombo: 0, cleared: Array(CHAPTERS.length).fill(false), dailyKey: key, bestRuns: [] };
  }
}

function isSavedRun(value: unknown): value is SavedRun {
  if (!value || typeof value !== 'object') return false;
  const run = value as Partial<SavedRun>;
  return typeof run.id === 'string'
    && typeof run.date === 'string'
    && typeof run.title === 'string'
    && (run.mode === 'chapter' || run.mode === 'sequence')
    && Number.isInteger(run.chapterIndex)
    && typeof run.distance === 'number'
    && Number.isFinite(run.distance) && run.distance > 0
    && (run.aspect === undefined || (Number.isFinite(run.aspect) && run.aspect > 0))
    && typeof run.score === 'number'
    && Array.isArray(run.targets)
    && run.targets.length > 0
    && run.targets.every((point) => !!point && Number.isFinite(point.x) && Number.isFinite(point.y))
    && Array.isArray(run.path)
    && run.path.length > 1
    && run.path.every((point) => !!point && Number.isFinite(point.x) && Number.isFinite(point.y));
}

function saveStats(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    showToast('本机储存空间不足，这次记录暂未保存');
  }
}

function formatScore(value: number): string {
  return String(Math.max(0, Math.round(value))).padStart(4, '0');
}

function titleFor(targetMode: GameMode, index: number): { title: string; subtitle: string } {
  if (targetMode === 'sequence') return { title: '影序', subtitle: '每天的灯位都一样，今天走到第几张座' };
  const chapter = CHAPTERS[index] ?? CHAPTERS[0];
  return { title: `第${['一', '二', '三', '四', '五', '六', '七', '八'][index]}幕 · ${chapter.title}`, subtitle: chapter.subtitle };
}

function currentTitle(): { title: string; subtitle: string } {
  return titleFor(mode, chapterIndex);
}

function setStageLevel(targetMode: GameMode, index: number, levelTargets: Point[]): void {
  const chapter = CHAPTERS[index] ?? CHAPTERS[0];
  stage.setLevel(targetMode === 'chapter' ? chapter : { title: '影序', subtitle: '', targets: levelTargets, laneWidth: 0.063, hazards: [] }, levelTargets);
}

function setMode(nextMode: GameMode): void {
  mode = nextMode;
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.mode === mode);
  });
  chapterIndex = mode === 'chapter' ? Math.min(chapterIndex, CHAPTERS.length - 1) : 0;
  startRun(true);
  showToast(mode === 'chapter' ? '剧目模式 · 从第一幕开始' : '影序模式 · 今日路线已固定');
}

function setupRun(): void {
  dom.stageShell?.classList.remove('is-playing', 'is-landed', 'is-failed', 'is-complete', 'is-paused', 'is-replaying');
  if (mode === 'sequence') {
    targets = makeDailyTargets(12);
  } else {
    targets = CHAPTERS[chapterIndex].targets.map((target) => ({ ...target }));
  }
  targetIndex = 0;
  score = 0;
  combo = 0;
  const startingShadow = initialShadowForTarget(targets[0]);
  lamp = clampLampToOrbit(lampForShadow(startingShadow));
  shadow = shadowFromLamp(lamp);
  shadowHidden = false;
  trajectory = [{ ...shadow }];
  trajectoryDistance = 0;
  trajectoryAspect = getStageAspect();
  elapsed = 0;
  replayState = null;
  setStageLevel(mode, chapterIndex, targets);
}

function startRun(silent = false): void {
  if (dragPointer !== null) releaseDrag();
  setupRun();
  status = 'idle';
  setHint(true);
  dom.actionLabel.textContent = '开始本幕';
  dom.actionButton.classList.remove('is-retry');
  dom.runNote.textContent = '记住脚尖的位置，灯和影朝相反方向移动。';
  dom.stageNotice.classList.remove('is-visible');
  dom.stageNotice.textContent = '';
  updateUi();
  if (!silent) sound.play('pause');
}

function beginPlay(): void {
  if (replayState || status === 'playing') return;
  status = 'playing';
  dom.stageShell?.classList.add('is-playing');
  dom.stageShell?.classList.remove('is-failed', 'is-complete', 'is-paused', 'is-landed');
  setHint(false);
  dom.actionLabel.textContent = '暂停本幕';
  dom.runNote.textContent = '凭感觉靠近亮起的影座，小心舞台边界。';
  void sound.warm();
  sound.play('start');
  updateUi();
}

function failRun(reason: 'hazard' | 'edge'): void {
  if (status !== 'playing') return;
  status = 'failed';
  shadowHidden = false;
  flashStage('fail');
  stats.bestCombo = Math.max(stats.bestCombo, combo);
  if (score > stats.bestScore) {
    stats.bestScore = score;
    sound.play('record');
    showToast('新纪录 · 这盏灯记住了你的路线');
  } else {
    sound.play('fail');
  }
  saveStats();
  dom.stageShell?.classList.add('is-failed');
  dom.stageShell?.classList.remove('is-playing');
  dom.actionLabel.textContent = '再来一次';
  dom.actionButton.classList.add('is-retry');
  dom.runNote.textContent = reason === 'hazard' ? '影子碰到了暖光窗棂，可以回放查看。' : '影子走出了舞台边缘，可以回放查看。';
  showStageNotice(reason === 'hazard' ? '暖光擦肩' : '影子出界');
  updateUi();
}

function currentRun(): Run {
  return {
    title: mode === 'sequence' ? '影序 · 12座' : currentTitle().title,
    mode, chapterIndex, score, targets, path: trajectory, distance: trajectoryDistance, aspect: trajectoryAspect,
  };
}

function completeRun(): void {
  status = 'complete';
  stats.bestCombo = Math.max(stats.bestCombo, combo);
  if (mode === 'chapter') stats.cleared[chapterIndex] = true;
  const savedRun: SavedRun = {
    ...currentRun(),
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: new Date().toISOString(),
  };
  stats.bestRuns = shortestRuns([...stats.bestRuns, savedRun]);
  if (score > stats.bestScore) {
    stats.bestScore = score;
    sound.play('record');
    showToast('新纪录 · 舞台为你亮了一下');
  } else {
    sound.play('perfect');
  }
  saveStats();
  dom.stageShell?.classList.add('is-complete');
  dom.stageShell?.classList.remove('is-playing');
  dom.actionButton.classList.remove('is-retry');
  dom.actionLabel.textContent = mode === 'chapter' && chapterIndex < CHAPTERS.length - 1 ? '下一幕' : '再演一次';
  const rank = stats.bestRuns.indexOf(savedRun);
  dom.runNote.textContent = rank < 0 ? '全部落座，可以回放查看这次的影路。' : `本机最短影路第 ${rank + 1} 名 · 已加入榜单`;
  showStageNotice(mode === 'sequence' ? '今夜散场，影序完成' : '这一幕，落座');
  updateUi();
}

function advanceChapterOrRestart(): void {
  if (status === 'complete' && mode === 'chapter' && chapterIndex < CHAPTERS.length - 1) {
    chapterIndex += 1;
    startRun(true);
    showToast(`第${['一', '二', '三', '四', '五', '六', '七', '八'][chapterIndex]}幕 · ${CHAPTERS[chapterIndex].title}`);
    return;
  }
  startRun();
}

function leaveReplay(): void {
  if (!replayState) return;
  dom.runNote.textContent = replayState.previousNote;
  dom.actionLabel.textContent = replayState.previousAction;
  replayState = null;
  dom.stageShell.classList.remove('is-replaying');
  setHint(status === 'idle');
  setStageLevel(mode, chapterIndex, targets);
  updateUi();
}

function updateReplayProgressUi(replay: ReplayState): void {
  dom.distance.textContent = (replay.run.distance * replay.progress).toFixed(3);
  dom.combo.textContent = `× ${replay.frame.activeIndex}`;
  dom.goalText.textContent = `影路回放 ${Math.round(replay.progress * 100)}%`;
}

function renderState(): RenderState {
  if (replayState) {
    const { frame, run } = replayState;
    return {
      lamp: lampForShadow(frame.point),
      shadow: frame.point,
      activeIndex: frame.activeIndex,
      trail: run.path,
      trailIndex: frame.index,
      shadowVisible: true,
      elapsed,
    };
  }
  return { lamp, shadow, activeIndex: targetIndex, shadowVisible: !shadowHidden, elapsed };
}

function updateUi(): void {
  const title = replayState ? { title: replayState.run.title, subtitle: '影子脚尖的完整移动回放' } : currentTitle();
  dom.chapterKicker.textContent = replayState ? `回看 · ${title.title}` : title.title;
  dom.chapterSubtitle.textContent = title.subtitle;
  dom.score.textContent = formatScore(replayState?.run.score ?? score);
  dom.bestScore.textContent = formatScore(stats.bestScore);
  dom.bestCombo.textContent = String(stats.bestCombo);
  dom.chaptersCleared.innerHTML = `${stats.cleared.filter(Boolean).length}<span>/8</span>`;
  if (replayState) {
    updateReplayProgressUi(replayState);
    dom.goalEyebrow.textContent = replayState.paused ? '回放已暂停' : '回放进度';
    dom.actionLabel.textContent = '返回游戏';
  } else {
    dom.combo.textContent = `× ${combo}`;
    dom.distance.textContent = trajectoryDistance.toFixed(3);
    dom.goalEyebrow.textContent = status === 'landed' ? '影子已落座' : status === 'failed' ? '本场结束' : status === 'complete' ? '演出完成' : '下一张影座';
    dom.goalText.textContent = status === 'landed' ? '松手，再拖灯珠继续'
      : status === 'failed' ? '回放影路或再来一次'
      : status === 'complete' ? '影座已全部点亮'
      : `让脚尖落进第 ${targetIndex + 1} 张影座`;
  }
  dom.dailyDate.textContent = replayState ? '正在回放' : mode === 'sequence' ? `UTC ${utcDaySeed().key}` : '今日固定路线';
  dom.pauseButton.disabled = !['playing', 'paused'].includes(status) || replayState !== null;
  dom.pauseButton.title = status === 'paused' ? '继续' : '暂停';
  dom.pauseButton.setAttribute('aria-label', dom.pauseButton.title);
  updateRail();
  updateReplayButton();
  updateLeaderboard();
  stage.update(renderState());
}

function updateReplayButton(): void {
  const replaying = replayState !== null && !replayState.finished;
  const canReplayRun = status === 'complete' || status === 'failed';
  dom.replayButton.disabled = !replaying && !replayState && (!canReplayRun || trajectory.length < 2);
  const label = replaying ? replayState?.paused ? '继续回放' : '暂停回放' : replayState ? '再看一次' : '回放影路';
  dom.replayLabel.textContent = replaying ? replayState?.paused ? '继续' : '暂停' : replayState ? '重播' : '回放';
  dom.replayButton.setAttribute('aria-label', label);
  dom.replayButton.title = label;
}

function updateLeaderboard(): void {
  dom.leaderboard.replaceChildren();
  if (stats.bestRuns.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'leaderboard-empty';
    empty.textContent = '完成一场演出后，最短的三条影路会留在这里。';
    dom.leaderboard.append(empty);
    return;
  }
  stats.bestRuns.forEach((run, index) => {
    const item = document.createElement('div');
    item.className = 'leaderboard-item';
    const rank = document.createElement('span');
    rank.className = 'leaderboard-rank';
    rank.textContent = String(index + 1).padStart(2, '0');
    const copy = document.createElement('div');
    copy.className = 'leaderboard-copy';
    const title = document.createElement('strong');
    title.textContent = run.title;
    const date = document.createElement('small');
    date.textContent = `${run.date.slice(0, 10)} · ${run.score}分`;
    copy.append(title, date);
    const result = document.createElement('div');
    result.className = 'leaderboard-result';
    const distance = document.createElement('strong');
    distance.className = 'leaderboard-distance';
    distance.textContent = run.distance.toFixed(3);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'leaderboard-replay';
    button.dataset.replayId = run.id;
    button.textContent = replayState?.recordId === run.id && !replayState.finished ? replayState.paused ? '已暂停' : '播放中' : '回放';
    button.setAttribute('aria-label', `回放第${index + 1}名影路`);
    result.append(distance, button);
    item.append(rank, copy, result);
    dom.leaderboard.append(item);
  });
}

function updateRail(): void {
  dom.rail.innerHTML = '';
  const currentMode = replayState?.run.mode ?? mode;
  const active = replayState?.frame.activeIndex ?? targetIndex;
  const chapterNumber = replayState?.run.chapterIndex ?? chapterIndex;
  if (currentMode === 'sequence') {
    const total = (replayState?.run.targets ?? targets).length;
    for (let index = 0; index < total; index += 1) {
      const item = document.createElement('span');
      item.className = `rail-dot ${index < active ? 'is-done' : ''} ${index === active ? 'is-active' : ''}`;
      item.title = `影座 ${index + 1}`;
      dom.rail.append(item);
    }
    return;
  }
  CHAPTERS.forEach((chapter, index) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `rail-dot ${index < chapterNumber || stats.cleared[index] ? 'is-done' : ''} ${index === chapterNumber ? 'is-active' : ''}`;
    item.title = `${index + 1}. ${chapter.title}`;
    item.textContent = String(index + 1).padStart(2, '0');
    item.disabled = !!replayState || (index > chapterIndex && !stats.cleared[index - 1]);
    item.addEventListener('click', () => {
      chapterIndex = index;
      startRun(true);
    });
    dom.rail.append(item);
  });
}

function setHint(visible: boolean): void {
  dom.stageHint.classList.toggle('is-visible', visible);
}

function showToast(message: string): void {
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => dom.toast.classList.remove('is-visible'), 2600);
}

function showStageNotice(message: string): void {
  dom.stageNotice.textContent = message;
  dom.stageNotice.classList.add('is-visible');
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => dom.stageNotice.classList.remove('is-visible'), 1700);
}

function flashStage(kind: 'hit' | 'fail' | 'record'): void {
  dom.stageFlash.dataset.kind = kind;
  dom.stageFlash.classList.remove('is-active');
  void dom.stageFlash.offsetWidth;
  dom.stageFlash.classList.add('is-active');
}

function getPointerPoint(event: PointerEvent, rect = canvas.getBoundingClientRect()): Point {
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
}

function getStageAspect(): number {
  const rect = canvas.getBoundingClientRect();
  return rect.width > 0 ? rect.height / rect.width : 1;
}

function recordTrajectoryPoint(point: Point): void {
  if (trajectory.length === 1) trajectoryAspect = getStageAspect();
  const previous = trajectory[trajectory.length - 1];
  const distance = distanceOnStage(previous, point, trajectoryAspect);
  if (distance === 0) return;
  trajectoryDistance += distance;
  trajectory.push({ ...point });
}

function startReplay(run: Run, recordId?: string): void {
  if (run.path.length < 2) return;
  releaseDrag();
  const timeline = buildTimeline(run, getStageAspect());
  replayState = {
    run, recordId, timeline,
    frame: sampleTimeline(timeline, 0),
    duration: Math.max(1800, Math.min(12000, run.distance * 2300)),
    startedAt: performance.now(),
    progress: 0,
    paused: false,
    finished: false,
    previousNote: replayState?.previousNote ?? dom.runNote.textContent ?? '',
    previousAction: replayState?.previousAction ?? dom.actionLabel.textContent ?? '',
  };
  setStageLevel(run.mode, run.chapterIndex, run.targets);
  setHint(false);
  dom.stageNotice.classList.remove('is-visible');
  dom.stageShell.classList.add('is-replaying');
  dom.runNote.textContent = '正在回放影子脚尖的完整移动轨迹。';
  updateUi();
  if (dom.stageShell.getBoundingClientRect().top < 0) {
    dom.stageShell.scrollIntoView({ block: 'center' });
  }
}

function toggleReplay(): void {
  if (!replayState) {
    if (status === 'failed' || status === 'complete') startReplay(currentRun());
  } else if (replayState.finished) {
    startReplay(replayState.run, replayState.recordId);
  } else {
    replayState.paused = !replayState.paused;
    if (!replayState.paused) replayState.startedAt = performance.now() - replayState.duration * replayState.progress;
    dom.runNote.textContent = replayState.paused ? '回放已暂停，再点一次继续。' : '正在回放影子脚尖的完整移动轨迹。';
    updateUi();
  }
}

function updateLamp(point: Point): void {
  if (status !== 'playing' && status !== 'landed') return;
  const nextLamp = clampLampToOrbit({ x: point.x - pointerOffset.x, y: point.y - pointerOffset.y });
  if (distanceBetween(nextLamp, lamp) < 1e-8) return;
  if (status === 'landed') beginPlay();
  shadowHidden = true;
  const target = targets[targetIndex];
  const hazards = mode === 'chapter' ? CHAPTERS[chapterIndex].hazards : [];
  const result = resolveMovement(shadow, shadowFromLamp(nextLamp), target, hazards);
  shadow = result.point;
  lamp = result.kind === 'move' ? nextLamp : lampForShadow(shadow);
  recordTrajectoryPoint(shadow);

  if (result.kind === 'move') return;
  releaseDrag();
  if (result.kind !== 'seat') {
    failRun(result.kind);
    return;
  }

  // Include the final movement from the contact point into the middle of the seat.
  const perfect = distanceBetween(shadow, target) < 0.028;
  shadow = { ...target };
  lamp = lampForShadow(shadow);
  recordTrajectoryPoint(shadow);
  shadowHidden = false;
  score += perfect ? 180 + combo * 14 : 100 + combo * 9;
  combo += 1;
  targetIndex += 1;
  flashStage(perfect ? 'record' : 'hit');
  if (targetIndex === targets.length) {
    completeRun();
    return;
  }
  status = 'landed';
  dom.stageShell.classList.remove('is-playing');
  dom.stageShell.classList.add('is-landed');
  dom.actionLabel.textContent = '继续本幕';
  dom.runNote.textContent = '影子已停在影座，松手后再拖灯珠。';
  showStageNotice(perfect ? '核心落座 · 完美' : '影子落座 · 停一拍');
  sound.play(perfect ? 'perfect' : 'hit');
  updateUi();
}

function onPointerDown(event: PointerEvent): void {
  if (dragPointer !== null || !event.isPrimary || event.button !== 0) return;
  if (replayState) return;
  if (status !== 'playing' && status !== 'landed' && status !== 'idle') return;
  const point = getPointerPoint(event);
  if (distanceBetween(point, lamp) > 0.11) {
    showToast('从金色灯珠附近开始拖动');
    return;
  }
  if (status === 'idle') beginPlay();
  dragPointer = event.pointerId;
  dragPointerType = event.pointerType;
  pointerOffset = { x: point.x - lamp.x, y: point.y - lamp.y };
  canvas.setPointerCapture(event.pointerId);
  dom.touchReadout.textContent = event.pointerType === 'mouse' ? '鼠标拖动中' : event.pointerType === 'pen' ? '笔尖拖动中' : '触屏拖动中';
  shell.classList.add('is-dragging');
  event.preventDefault();
}

function onPointerMove(event: PointerEvent): void {
  if (dragPointer !== event.pointerId) return;
  const rect = canvas.getBoundingClientRect();
  for (const sample of event.getCoalescedEvents?.() ?? []) {
    updateLamp(getPointerPoint(sample, rect));
    if (dragPointer === null) break;
  }
  if (dragPointer !== null) updateLamp(getPointerPoint(event, rect));
  if (dragPointer !== null) {
    dom.distance.textContent = trajectoryDistance.toFixed(3);
    sound.play('move');
  }
  event.preventDefault();
}

function endPointer(event: PointerEvent): void {
  if (dragPointer === event.pointerId) releaseDrag();
}

function onPointerUp(event: PointerEvent): void {
  if (dragPointer !== event.pointerId) return;
  updateLamp(getPointerPoint(event));
  dom.distance.textContent = trajectoryDistance.toFixed(3);
  endPointer(event);
}

function releaseDrag(): void {
  if (dragPointer === null) return;
  const pointerId = dragPointer;
  dragPointer = null;
  shell.classList.remove('is-dragging');
  dom.touchReadout.textContent = dragPointerType === 'mouse' ? '鼠标拖动' : dragPointerType === 'pen' ? '笔尖操作' : '一指操作';
  if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
}

function togglePause(): void {
  if (replayState) return;
  if (status === 'playing') {
    if (dragPointer !== null) releaseDrag();
    status = 'paused';
    dom.stageShell?.classList.add('is-paused');
    dom.actionLabel.textContent = '继续本幕';
    dom.runNote.textContent = '灯芯暂时收住了，准备好再继续。';
    sound.play('pause');
  } else if (status === 'paused') {
    beginPlay();
  }
  updateUi();
}

function openHelp(): void {
  dom.modalTitle.textContent = '灯往哪边，影子往反方向';
  dom.modalCopy.textContent = '先记住脚尖的位置，拖动金色灯珠后影子隐去，中途松手也不会显形。脚尖进入青色影座时，光和影会停住并显形，松手后再拖灯继续。越过舞台边界或碰到红色光栅即散场。每局都能回放，成功路线中最短的三条保存在本机。';
  dom.modalAction.textContent = '知道了';
  if (!dom.modal.open) dom.modal.showModal();
}

function animate(now: number): void {
  const delta = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (status === 'playing' && !replayState) elapsed += delta;
  if (replayState && !replayState.paused && !replayState.finished) {
    replayState.progress = Math.max(0, Math.min(1, (now - replayState.startedAt) / replayState.duration));
    const previousSeat = replayState.frame.activeIndex;
    replayState.frame = sampleTimeline(replayState.timeline, replayState.progress);
    if (replayState.run.mode === 'sequence' && previousSeat !== replayState.frame.activeIndex) updateRail();
    updateReplayProgressUi(replayState);
    if (replayState.progress >= 1) {
      replayState.finished = true;
      dom.runNote.textContent = '轨迹回放完成，点击回放键可以再看一次。';
      updateUi();
    }
  }
  stage.update(renderState());
  requestAnimationFrame(animate);
}

stage = new ThreeStage(canvas, () => showToast('舞台正在重新点灯，请再拖一次。'));

document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => button.addEventListener('click', () => setMode((button.dataset.mode ?? 'chapter') as GameMode)));
canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
canvas.addEventListener('pointermove', onPointerMove, { passive: false });
canvas.addEventListener('pointerup', onPointerUp, { passive: false });
canvas.addEventListener('pointercancel', endPointer, { passive: false });
canvas.addEventListener('lostpointercapture', endPointer);
dom.actionButton.addEventListener('click', () => {
  if (replayState) { leaveReplay(); return; }
  void sound.warm();
  if (status === 'complete') advanceChapterOrRestart();
  else if (status === 'failed') startRun();
  else if (status === 'playing') togglePause();
  else beginPlay();
});
dom.restartButton.addEventListener('click', () => { void sound.warm(); startRun(); });
dom.replayButton.addEventListener('click', toggleReplay);
dom.leaderboard.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>('[data-replay-id]');
  if (!button) return;
  const run = stats.bestRuns.find((item) => item.id === button.dataset.replayId);
  if (run) startReplay(run, run.id);
});
dom.pauseButton.addEventListener('click', togglePause);
dom.soundToggle.addEventListener('click', () => {
  const muted = sound.toggle();
  dom.soundToggle.classList.toggle('is-muted', muted);
  dom.soundToggle.setAttribute('aria-label', muted ? '打开声音' : '关闭声音');
  showToast(muted ? '声音已关闭' : '声音已打开');
  if (!muted) { void sound.warm(); sound.play('hit'); }
});
dom.helpToggle.addEventListener('click', openHelp);
dom.modalAction.addEventListener('click', () => dom.modal.close());
dom.modalClose.addEventListener('click', () => dom.modal.close());
dom.modal.addEventListener('click', (event) => { if (event.target === dom.modal) dom.modal.close(); });
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && dom.modal.open) dom.modal.close();
  if (event.key.toLowerCase() === 'r') startRun();
  if (event.key === ' ' || event.key === 'Enter') {
    if (document.activeElement === document.body) dom.actionButton.click();
  }
});
window.addEventListener('visibilitychange', () => { if (document.hidden && status === 'playing') togglePause(); });
window.addEventListener('blur', releaseDrag);

dom.year.textContent = String(new Date().getFullYear());
startRun(true);
requestAnimationFrame(animate);

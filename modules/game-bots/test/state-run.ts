/**
 * The `loregame` parser and the `loregame-state` node on the owner's faked Telegram account, on an
 * instance's data volume and event log as the image's entry point makes them, so that a test stops
 * it and starts it again: what the state applies, keeps, announces and refuses. The owner is
 * `alice`.
 */
import { TELEGRAM_USER } from '@megabottron1999/connectors/plugins/telegram-user.ts';
import {
  type BusEvent,
  Core,
  CoreEventLog,
  FakeConnector,
  type FakeConnectorOptions,
  fakeConnectorPlugin,
  GraphFile,
  type Heard,
  type InboundDocument,
  type InboundMedia,
  type Instance,
  type Media,
  type Plugin,
  VirtualClock,
} from '@megabottron1999/core';
import fs from 'node:fs';
import path from 'node:path';
import { LOREGAME_STATE } from '#src/loregame-state.ts';
import { loregamePlugin } from '#src/plugins/loregame.ts';
import { loregameStatePlugin } from '#src/plugins/loregame-state.ts';

type FakeFile = NonNullable<FakeConnectorOptions['files']>[number];

const OWNER = 'alice';
/** The owner's id, with `ids` (D167). */
export const OWNER_ID = '1000';
const DM = '@LoreGameBot';
export const MIN = 60_000;
export const T0 = Date.parse('2026-11-06T12:00:00Z');
/** The game's group, when a test reads it. */
export const GROUP = '-1001';

/**
 * A fake account whose people directory is kept in `file` across starts, as a Telegram account
 * keeps its in its store.
 */
class KeptPeopleConnector extends FakeConnector {
  constructor(o: FakeConnectorOptions, file: string) {
    super(o);
    const docs = (): Record<string, unknown> =>
      fs.existsSync(file)
        ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)
        : {};
    this.keepPeople({
      read: <T>(name: string) => docs()[name] as T | undefined,
      write: (name, value) => fs.writeFileSync(file, JSON.stringify({ ...docs(), [name]: value })),
    });
  }
}

/**
 * An instance in `dir`, from `at`; `config`, the state node's; `group`: the parser also reads the
 * game's group (`GROUP`), from every sender, as a graph that names the bans' players needs;
 * `photos`: the account fetches the photos a test gives (MegaBotTron1999's D151), and the state's
 * `photo` input is bound to it (with the group); `given`, the photos it holds from its start, of
 * messages an earlier start heard; `files`, that it fetches files too (D255), and those it holds;
 * `fileLimits`, the most the state's files may take; `ids`: the account has an id and a people directory (D167);
 * `keptPeople`: and that directory is kept across starts, in `dir`.
 */
export async function bootState(
  dir: string,
  o: {
    at?: number;
    config?: object;
    group?: boolean;
    photos?: boolean;
    given?: { chat: string; message: string; photo: Media | string }[];
    files?: FakeFile[];
    fileLimits?: { file?: number; total?: number };
    ids?: boolean;
    keptPeople?: boolean;
  } = {}
) {
  const graphed = o.group === true || o.photos === true;
  if (graphed) {
    const graph = {
      version: 2,
      nodes: [
        { id: TELEGRAM_USER, plugin: TELEGRAM_USER, account: `telegram:${OWNER}` },
        { id: 'loregame', plugin: 'loregame' },
        { id: LOREGAME_STATE, plugin: LOREGAME_STATE },
      ],
      edges: [
        {
          from: `${TELEGRAM_USER}.chat`,
          to: 'loregame.chat',
          type: 'chat-in',
          reads: [DM, GROUP],
        },
        { from: 'loregame.events', to: `${LOREGAME_STATE}.events`, type: 'events' },
        { from: 'loregame.interface', to: `${LOREGAME_STATE}.parser`, type: 'interface' },
        ...(o.photos === true
          ? [
              {
                from: `${TELEGRAM_USER}.interface`,
                to: `${LOREGAME_STATE}.photo`,
                type: 'interface',
              },
            ]
          : []),
      ],
    };
    fs.mkdirSync(path.join(dir, 'graph'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'graph', 'graph.json'), JSON.stringify(graph));
  }
  const clock = new VirtualClock(o.at ?? T0);
  const log = new CoreEventLog(path.join(dir, 'events'));
  const options: FakeConnectorOptions = {
    account: `telegram:${OWNER}`,
    ...(o.photos === true ? { photos: o.given ?? [] } : {}),
    ...(o.files === undefined ? {} : { files: o.files }),
    // `ids`: the account has an id and a people directory (D167), as a Telegram one does.
    ...(o.ids === true ? { people: true, selfId: OWNER_ID } : {}),
  };
  // `keptPeople`: with an id, its directory kept across starts.
  const account =
    o.keptPeople === true
      ? new KeptPeopleConnector({ ...options, selfId: OWNER_ID }, path.join(dir, 'people.json'))
      : new FakeConnector(options);
  const records: BusEvent[] = [];
  /** The lines the process log printed (its plugins' warnings among them). */
  const printed: string[] = [];
  const core = new Core({
    clock,
    dataDir: path.join(dir, 'data'),
    ...(graphed ? { graphFile: new GraphFile(path.join(dir, 'graph')) } : {}),
    events: log,
    print: (line) => printed.push(line),
    ...(o.fileLimits === undefined ? {} : { fileLimits: o.fileLimits }),
    // Every line as it comes, none counted.
    collapseMs: 0,
    record: (r) => {
      records.push(r as BusEvent);
      return log.write(r);
    },
    ...(o.config === undefined ? {} : { config: { [LOREGAME_STATE]: o.config } }),
  });
  // The state node's instance, for its actions (the core gives a test no other handle on them).
  let state: Instance | undefined;
  const captured: Plugin = {
    ...loregameStatePlugin,
    create: async (ctx) => (state = await loregameStatePlugin.create(ctx)),
  };
  core.register(fakeConnectorPlugin(TELEGRAM_USER, account), loregamePlugin, captured);
  await core.start();
  account.open();
  // Message ids that no earlier start of the same instance used.
  let n = Math.floor(clock.now() / 1000);
  /** Lets the state keep what it applied (once the bus's delivery is over). */
  const settle = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
  };
  /** A message of the bot, in private unless it says otherwise. */
  const bot = async (text: string, m: Partial<Heard> = {}): Promise<void> => {
    account.hear({
      chat: DM,
      senderUsername: 'LoreGameBot',
      time: clock.now(),
      id: String(n++),
      text,
      ...m,
    });
    await settle();
  };
  /** A command of the owner's, in private. */
  const owner = async (text: string): Promise<string> => {
    const id = String(n++);
    account.hear({ chat: DM, senderUsername: OWNER, own: true, time: clock.now(), id, text });
    await settle();
    return id;
  };
  /** A turn of the owner's and the bot's answer to it, a rest later (the next turn is allowed). */
  const turn = async (reply: string): Promise<void> => {
    await owner('/lore');
    await bot(reply);
    clock.advance(31 * MIN);
  };
  const read = (name: string, input?: Record<string, unknown>): unknown => {
    const r = core.controls.read(LOREGAME_STATE, name, input);
    if ('error' in r) throw new Error(r.error);
    return r.value;
  };
  /**
   * A message in the group: from `sender` (a bot account's with `senderBot`), replying to
   * `replyTo`; the bot's, if `sender` is its;
   * with `photo`, a photo (its text the caption), the one the account fetches for it (a why:
   * refused); `file`, the file the account fetches for it (a why: to ask again; a `FileRefusal`);
   * `media` and `document`, what it carries besides its text otherwise.
   */
  const group = async (
    senderUsername: string,
    text: string,
    m: {
      replyTo?: string;
      own?: boolean;
      buttons?: string[][];
      photo?: Media | string;
      file?: FakeFile['file'];
      document?: InboundDocument;
      senderId?: string;
      senderBot?: boolean;
      media?: InboundMedia;
    } = {}
  ): Promise<string> => {
    const id = String(n++);
    const { photo, file, ...heard } = m;
    if (file !== undefined) account.giveFile(GROUP, id, file);
    if (photo !== undefined) account.givePhoto(GROUP, id, photo);
    const media = heard.media ?? (photo === undefined ? undefined : { kind: 'photo' as const });
    account.hear({
      chat: GROUP,
      senderUsername,
      time: clock.now(),
      id,
      text,
      ...heard,
      ...(media === undefined ? {} : { media }),
    });
    await settle();
    return id;
  };
  /** Lets the state fetch what it asked for, and keep what it was given. */
  const fetched = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  };
  /**
   * An edit of a message of the bot's (MegaBotTron1999's D144: a button pressed changes it): its
   * `id`, its text now, the message it replies to, when it was said (`time`); edited now.
   */
  const edit = async (
    id: string,
    text: string,
    m: { chat?: string; replyTo?: string; time: number; buttons?: string[][] }
  ): Promise<void> => {
    account.hearEdit({
      chat: m.chat ?? GROUP,
      senderUsername: 'LoreGameBot',
      time: m.time,
      id,
      text,
      ...(m.replyTo === undefined ? {} : { replyTo: m.replyTo }),
      ...(m.buttons === undefined ? {} : { buttons: m.buttons }),
      edited: clock.now(),
    });
    await settle();
  };
  /**
   * Each command's readiness, as the state tells a shell player (`state.ready`, MegaBotTron1999's
   * D141).
   */
  const ready = (): Record<string, { ready: boolean; until?: number; why?: string }> => {
    const r = core.controls.read(LOREGAME_STATE, 'ready');
    if ('error' in r) throw new Error(r.error);
    return r.value as Record<string, { ready: boolean; until?: number; why?: string }>;
  };
  /** Until when the bot rests, and why, as the state's readiness of the turn (`/lore`) says. */
  const rest = (): { until: number; why: string } | undefined => {
    const lore = ready()['/lore'];
    return lore === undefined || lore.ready || lore.until === undefined
      ? undefined
      : { until: lore.until, why: lore.why ?? '' };
  };
  const of = (type: string): BusEvent[] => records.filter((r) => r.type === type);
  /** Every event published so far, in order. */
  const all = (): BusEvent[] => [...records];
  /** One of the state node's actions, called as a consumer's edge would (`actions.<name>`). */
  const act = (name: string, input: unknown): unknown => {
    const actions = state?.interface?.['actions'] as
      Record<string, (input: unknown) => unknown> | undefined;
    const f = actions?.[name];
    if (f === undefined) throw new Error(`no action ${name}`);
    return f(input);
  };
  return {
    core,
    clock,
    log,
    account,
    bot,
    owner,
    turn,
    read,
    act,
    of,
    all,
    settle,
    group,
    fetched,
    edit,
    rest,
    ready,
    printed,
  };
}

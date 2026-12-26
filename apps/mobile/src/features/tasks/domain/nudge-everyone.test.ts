import {
  nudgeEveryoneConfirm,
  nudgeEveryoneDetail,
  nudgeWhatsAppMessage,
  WHATSAPP_TASK_LIMIT,
} from './nudge-everyone';

describe('KD-49 Nudge everyone texts', () => {
  it('says whom the item reaches, or why it is dimmed', () => {
    expect(nudgeEveryoneDetail({ blocker: null, people: 1, notOnApp: 0 })).toBe(
      'Remind 1 person about their open tasks',
    );
    expect(nudgeEveryoneDetail({ blocker: null, people: 6, notOnApp: 2 })).toBe(
      'Remind 6 people about their open tasks',
    );
    expect(nudgeEveryoneDetail({ blocker: null, people: 0, notOnApp: 2 })).toBe(
      'On WhatsApp: 2 people not on Karyavali yet',
    );
    expect(nudgeEveryoneDetail({ blocker: 'no_tasks', people: 0, notOnApp: 0 })).toBe(
      'No open tasks with someone to nudge',
    );
    expect(nudgeEveryoneDetail({ blocker: 'already_nudged', people: 3, notOnApp: 0 })).toBe(
      'Nudged everyone today. You can nudge again tomorrow.',
    );
  });

  it('builds the confirm title with plural people and tasks', () => {
    expect(nudgeEveryoneConfirm({ people: 6, tasks: 11, notOnApp: 0 })).toEqual({
      title: 'Nudge 6 people about 11 open tasks?',
      body: 'Each person gets one reminder in their Inbox for all their tasks.',
    });
    expect(nudgeEveryoneConfirm({ people: 1, tasks: 1, notOnApp: 2 }).title).toBe(
      'Nudge 1 person about 1 open task?',
    );
    expect(nudgeEveryoneConfirm({ people: 1, tasks: 1, notOnApp: 2 }).body).toMatch(
      /2 people not on Karyavali yet can get it on WhatsApp after\.$/,
    );
  });

  it('lists the tasks in the WhatsApp message, capped, with the install link', () => {
    const msg = nudgeWhatsAppMessage({
      name: 'Dev',
      projectName: 'Home',
      titles: ['Fix the gate', 'Paint'],
      appLink: 'https://example.test/app',
    });
    expect(msg).toBe(
      'Hi Dev, a reminder about your open tasks in *Home*:\n• Fix the gate\n• Paint\n\nhttps://example.test/app',
    );
    const mixed = nudgeWhatsAppMessage({ name: 'Dev', projectName: null, titles: ['A', 'B'] });
    expect(mixed).toContain('Hi Dev, a reminder about your open tasks:\n• A\n• B');
    const many = nudgeWhatsAppMessage({
      name: 'Dev',
      projectName: 'Home',
      titles: Array.from({ length: WHATSAPP_TASK_LIMIT + 3 }, (_, i) => `T${i}`),
    });
    expect(many).toContain('…and 3 more');
    expect(many).not.toContain(`T${WHATSAPP_TASK_LIMIT}\n`);
  });
});

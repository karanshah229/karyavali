// Unit test of the Auth templates script (no network): node --test scripts/auth-templates.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { desiredFields, diff, parseArgs, patchBody, splitChanges } from './auth-templates.mjs';

test('--project is required and limited to Karyavali projects', () => {
  assert.throws(() => parseArgs([]), /required/);
  assert.throws(() => parseArgs(['--dry-run']), /required/);
  assert.throws(() => parseArgs(['--project', 'kamdhenu-todo']), /Refusing/);
  assert.throws(() => parseArgs(['--project', 'karyavali-dev', '--force']), /Unknown/);
  assert.deepEqual(parseArgs(['--project', 'karyavali-dev', '--dry-run']), {
    project: 'karyavali-dev',
    dryRun: true,
  });
  assert.deepEqual(parseArgs(['--project=karyavali-prod']), {
    project: 'karyavali-prod',
    dryRun: false,
  });
});

test('content becomes field paths, body lines joined', () => {
  const fields = desiredFields({
    defaultLocale: 'en',
    email: { resetPasswordTemplate: { subject: 'S', body: ['<p>a</p>', '<p>b</p>'] } },
  });
  assert.deepEqual(fields, {
    'notification.defaultLocale': 'en',
    'notification.sendEmail.resetPasswordTemplate.subject': 'S',
    'notification.sendEmail.resetPasswordTemplate.body': '<p>a</p>\n<p>b</p>',
  });
});

test('diff lists only changed fields; patch body holds only those', () => {
  const config = {
    notification: {
      defaultLocale: 'en',
      sendEmail: { resetPasswordTemplate: { subject: 'Old', replyTo: 'noreply' } },
    },
    client: { apiKey: 'never-sent' },
  };
  const changes = diff(config, {
    'notification.defaultLocale': 'en',
    'notification.sendEmail.resetPasswordTemplate.subject': 'New',
    'notification.sendEmail.resetPasswordTemplate.senderDisplayName': 'Karyavali',
  });
  assert.deepEqual(
    changes.map((c) => c.field),
    [
      'notification.sendEmail.resetPasswordTemplate.subject',
      'notification.sendEmail.resetPasswordTemplate.senderDisplayName',
    ],
  );
  assert.deepEqual(patchBody(changes), {
    notification: {
      sendEmail: { resetPasswordTemplate: { subject: 'New', senderDisplayName: 'Karyavali' } },
    },
  });
});

test('sender settings are applied apart from subjects and bodies', () => {
  const changes = [
    { field: 'notification.defaultLocale' },
    { field: 'notification.sendEmail.verifyEmailTemplate.senderDisplayName' },
    { field: 'notification.sendEmail.verifyEmailTemplate.subject' },
    { field: 'notification.sendEmail.resetPasswordTemplate.body' },
    { field: 'notification.sendEmail.resetPasswordTemplate.bodyFormat' },
  ];
  const [settings, wording] = splitChanges(changes);
  assert.deepEqual(
    settings.map((c) => c.field.split('.').at(-1)),
    ['defaultLocale', 'senderDisplayName'],
  );
  assert.deepEqual(
    wording.map((c) => c.field.split('.').at(-1)),
    ['subject', 'body', 'bodyFormat'],
  );
});

test('the checked-in content only touches editable fields', () => {
  const content = JSON.parse(readFileSync(new URL('./auth-templates.json', import.meta.url)));
  for (const [template, values] of Object.entries(content.email)) {
    // Firebase fixes the body of every built-in email except password reset.
    if (template !== 'resetPasswordTemplate') assert.equal(values.body, undefined, template);
  }
  assert.equal(content.sms, undefined, 'the SMS text cannot be changed');
});

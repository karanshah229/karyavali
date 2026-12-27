/**
 * Push texts per language (D16, ux-spec 16.3). The recipient's `people.locale` picks the
 * language; anything else is English. Placeholders use `{name}` (see fillTemplate). Task titles,
 * project names, Status names and rule names are stored data and are never translated.
 * Glossary per language: .ai/engineering/i18n.md.
 */
import type { Locale, PluralForms, Role } from '@karyavali/shared';

export interface PushStrings {
  someone: string;
  aTask: string;
  anotherStatus: string;
  due: string;
  quote: string;
  quotedBody: string;
  ruleVia: string;
  ruleAssignedTitle: string;
  ruleMovedTitle: string;
  ruleCompletedTitle: string;
  assignedTitle: string;
  mentionedTitle: string;
  repliedTitle: string;
  commentedTitle: string;
  movedTitle: string;
  completedTitle: string;
  addedTitle: string;
  addedRole: string;
  openTasks: PluralForms;
  roles: Record<Role, string>;
  ownerTitle: string;
  ownerBody: string;
  joinedTitle: string;
  joinedTaskBody: string;
  joinedProjectBody: string;
  dueTomorrow: string;
  dueAt: string;
  dueToday: string;
  /** KD-39 */
  nudgedTitle: string;
  /** KD-49: body of a nudge about several tasks. */
  nudgedTasksBody: PluralForms;
  /** KD-61: the same for tasks of several projects. */
  nudgedTasksMixedBody: PluralForms;
  /** KD-48: a bulk change of several tasks. */
  movedTasksTitle: PluralForms;
  movedTasksMixedTitle: PluralForms;
  completedTasksTitle: PluralForms;
  assignedTasksTitle: PluralForms;
  /** KD-94 */
  approvedTitle: string;
  approvedTasksTitle: PluralForms;
  approvalAskedTitle: string;
  approvalAskedBody: string;
  approvalAskedTasksTitle: PluralForms;
  approverTitle: string;
  /** `{n}`: how many besides `{project}`. */
  approverProjectsTitle: PluralForms;
  approverOwnerTitle: string;
  approverBody: string;
  approverTasksBody: PluralForms;
  approverTaskTitle: string;
  sentBackTitle: string;
}

export const PUSH_TEXT: Record<Locale, PushStrings> = {
  en: {
    someone: 'Someone',
    aTask: 'a task',
    anotherStatus: 'another status',
    due: 'Due {date}',
    quote: '"{excerpt}"',
    quotedBody: '{task}: {quote}',
    ruleVia: 'Rule "{rule}"',
    ruleAssignedTitle: 'A rule assigned you a task',
    ruleMovedTitle: '{task} moved to {status}',
    ruleCompletedTitle: '{task} was completed',
    assignedTitle: '{actor} assigned you a task',
    mentionedTitle: '{actor} mentioned you',
    repliedTitle: '{actor} replied to you',
    commentedTitle: '{actor} commented on {task}',
    movedTitle: '{actor} moved {task} to {status}',
    completedTitle: '{actor} completed {task}',
    addedTitle: '{actor} added you to {project}',
    addedRole: "You're a {role}.",
    openTasks: { one: '{n} open task.', other: '{n} open tasks.' },
    roles: { owner: 'Owner', member: 'Member', viewer: 'Viewer' },
    ownerTitle: '{actor} made you the owner of {project}',
    ownerBody: 'You now manage its members and settings.',
    joinedTitle: '{actor} joined Karyavali',
    joinedTaskBody: 'They can now see {task}.',
    joinedProjectBody: 'They joined {project}.',
    dueTomorrow: '{task} is due tomorrow',
    dueAt: '{task} is due at {time}',
    dueToday: '{task} is due today',
    nudgedTitle: '{actor} nudged you',
    nudgedTasksBody: { one: '{n} task in {project}', other: '{n} tasks in {project}' },
    nudgedTasksMixedBody: { one: '{n} task', other: '{n} tasks' },
    movedTasksTitle: {
      one: '{actor} moved {n} task to {status}',
      other: '{actor} moved {n} tasks to {status}',
    },
    movedTasksMixedTitle: {
      one: '{actor} changed the Status of {n} task',
      other: '{actor} changed the Status of {n} tasks',
    },
    completedTasksTitle: {
      one: '{actor} completed {n} task',
      other: '{actor} completed {n} tasks',
    },
    assignedTasksTitle: {
      one: '{actor} assigned you {n} task',
      other: '{actor} assigned you {n} tasks',
    },
    approvedTitle: '{actor} approved {task}',
    approvedTasksTitle: { one: '{actor} approved {n} task', other: '{actor} approved {n} tasks' },
    approvalAskedTitle: '{actor} finished {task}',
    approvalAskedBody: 'Waiting for your approval',
    approvalAskedTasksTitle: {
      one: '{actor} finished {n} task',
      other: '{actor} finished {n} tasks',
    },
    approverTitle: 'You now approve tasks in {project}',
    approverProjectsTitle: {
      one: 'You now approve tasks in {project} and {n} more project',
      other: 'You now approve tasks in {project} and {n} more projects',
    },
    approverOwnerTitle: "{name} can't approve in {project}. You do.",
    approverBody: 'Finished tasks wait for you before they are done.',
    approverTasksBody: {
      one: '{n} task is waiting for your approval',
      other: '{n} tasks are waiting for your approval',
    },
    approverTaskTitle: '{task} is waiting for your approval',
    sentBackTitle: '{actor} sent back {task}',
  },
  hi: {
    someone: 'कोई',
    aTask: 'एक काम',
    anotherStatus: 'दूसरे स्टेटस',
    due: 'अंतिम तिथि {date}',
    quote: '"{excerpt}"',
    quotedBody: '{task}: {quote}',
    ruleVia: 'नियम "{rule}"',
    ruleAssignedTitle: 'एक नियम ने आपको काम सौंपा',
    ruleMovedTitle: '{task} अब {status} में है',
    ruleCompletedTitle: '{task} पूरा हुआ',
    assignedTitle: '{actor} ने आपको एक काम सौंपा',
    mentionedTitle: '{actor} ने आपका ज़िक्र किया',
    repliedTitle: '{actor} ने आपको जवाब दिया',
    commentedTitle: '{actor} ने {task} पर टिप्पणी की',
    movedTitle: '{actor} ने {task} को {status} में डाला',
    completedTitle: '{actor} ने {task} पूरा किया',
    addedTitle: '{actor} ने आपको {project} में जोड़ा',
    addedRole: 'आप {role} हैं।',
    openTasks: { one: '{n} खुला काम।', other: '{n} खुले काम।' },
    roles: { owner: 'मालिक', member: 'सदस्य', viewer: 'दर्शक' },
    ownerTitle: '{actor} ने आपको {project} का मालिक बनाया',
    ownerBody: 'अब इसके सदस्य और सेटिंग्स आप संभालते हैं।',
    joinedTitle: '{actor} Karyavali पर आ गए',
    joinedTaskBody: 'अब वे {task} देख सकते हैं।',
    joinedProjectBody: 'वे {project} में जुड़ गए।',
    dueTomorrow: '{task} कल तक करना है',
    dueAt: '{task} {time} तक करना है',
    dueToday: '{task} आज करना है',
    nudgedTitle: '{actor} ने आपको याद दिलाया',
    nudgedTasksBody: { one: '{project} में {n} काम', other: '{project} में {n} काम' },
    nudgedTasksMixedBody: { one: '{n} काम', other: '{n} काम' },
    movedTasksTitle: {
      one: '{actor} ने {n} काम {status} में ले जाया',
      other: '{actor} ने {n} काम {status} में ले जाए',
    },
    movedTasksMixedTitle: {
      one: '{actor} ने {n} काम का स्टेटस बदला',
      other: '{actor} ने {n} कामों का स्टेटस बदला',
    },
    completedTasksTitle: { one: '{actor} ने {n} काम पूरा किया', other: '{actor} ने {n} काम पूरे किए' },
    assignedTasksTitle: {
      one: '{actor} ने आपको {n} काम सौंपा',
      other: '{actor} ने आपको {n} काम सौंपे',
    },
    approvedTitle: '{actor} ने {task} को मंज़ूरी दी',
    approvedTasksTitle: {
      one: '{actor} ने {n} काम को मंज़ूरी दी',
      other: '{actor} ने {n} कामों को मंज़ूरी दी',
    },
    approvalAskedTitle: '{actor} ने {task} पूरा किया',
    approvalAskedBody: 'आपकी मंज़ूरी का इंतज़ार है',
    approvalAskedTasksTitle: {
      one: '{actor} ने {n} काम पूरा किया',
      other: '{actor} ने {n} काम पूरे किए',
    },
    approverTitle: 'अब {project} के कामों को आप मंज़ूरी देते हैं',
    approverProjectsTitle: {
      one: 'अब {project} और {n} अन्य प्रोजेक्ट के कामों को आप मंज़ूरी देते हैं',
      other: 'अब {project} और {n} अन्य प्रोजेक्ट के कामों को आप मंज़ूरी देते हैं',
    },
    approverOwnerTitle: '{name} {project} में मंज़ूरी नहीं दे सकते। अब आप देते हैं।',
    approverBody: 'पूरे हुए काम आपकी मंज़ूरी के बाद ही पूरे माने जाते हैं।',
    approverTasksBody: {
      one: '{n} काम को आपकी मंज़ूरी का इंतज़ार है',
      other: '{n} कामों को आपकी मंज़ूरी का इंतज़ार है',
    },
    approverTaskTitle: '{task} को आपकी मंज़ूरी का इंतज़ार है',
    sentBackTitle: '{actor} ने {task} वापस भेजा',
  },
  fr: {
    someone: "Quelqu'un",
    aTask: 'une tâche',
    anotherStatus: 'un autre statut',
    due: 'Échéance {date}',
    quote: '« {excerpt} »',
    quotedBody: '{task} : {quote}',
    ruleVia: 'Règle « {rule} »',
    ruleAssignedTitle: 'Une règle vous a attribué une tâche',
    ruleMovedTitle: '{task} : passage à {status}',
    ruleCompletedTitle: 'Tâche terminée : {task}',
    assignedTitle: '{actor} vous a attribué une tâche',
    mentionedTitle: '{actor} vous a mentionné',
    repliedTitle: '{actor} vous a répondu',
    commentedTitle: '{actor} a commenté {task}',
    movedTitle: '{actor} a déplacé {task} vers {status}',
    completedTitle: '{actor} a terminé {task}',
    addedTitle: '{actor} vous a ajouté à {project}',
    addedRole: 'Vous êtes {role}.',
    openTasks: { one: '{n} tâche ouverte.', other: '{n} tâches ouvertes.' },
    roles: { owner: 'propriétaire', member: 'membre', viewer: 'lecteur' },
    ownerTitle: '{actor} vous a nommé propriétaire de {project}',
    ownerBody: 'Vous gérez maintenant ses membres et ses réglages.',
    joinedTitle: '{actor} a rejoint Karyavali',
    joinedTaskBody: '{task} lui est maintenant visible.',
    joinedProjectBody: 'A rejoint {project}.',
    dueTomorrow: '{task} : échéance demain',
    dueAt: '{task} : échéance à {time}',
    dueToday: "{task} : échéance aujourd'hui",
    nudgedTitle: '{actor} vous a relancé',
    nudgedTasksBody: { one: '{n} tâche dans {project}', other: '{n} tâches dans {project}' },
    nudgedTasksMixedBody: { one: '{n} tâche', other: '{n} tâches' },
    movedTasksTitle: {
      one: '{actor} a déplacé {n} tâche vers {status}',
      other: '{actor} a déplacé {n} tâches vers {status}',
    },
    movedTasksMixedTitle: {
      one: '{actor} a changé le statut de {n} tâche',
      other: '{actor} a changé le statut de {n} tâches',
    },
    completedTasksTitle: {
      one: '{actor} a terminé {n} tâche',
      other: '{actor} a terminé {n} tâches',
    },
    assignedTasksTitle: {
      one: '{actor} vous a attribué {n} tâche',
      other: '{actor} vous a attribué {n} tâches',
    },
    approvedTitle: '{actor} a approuvé {task}',
    approvedTasksTitle: {
      one: '{actor} a approuvé {n} tâche',
      other: '{actor} a approuvé {n} tâches',
    },
    approvalAskedTitle: '{actor} a fini {task}',
    approvalAskedBody: 'En attente de votre approbation',
    approvalAskedTasksTitle: {
      one: '{actor} a fini {n} tâche',
      other: '{actor} a fini {n} tâches',
    },
    approverTitle: 'Vous approuvez maintenant les tâches de {project}',
    approverProjectsTitle: {
      one: 'Vous approuvez maintenant les tâches de {project} et de {n} autre projet',
      other: 'Vous approuvez maintenant les tâches de {project} et de {n} autres projets',
    },
    approverOwnerTitle: "{name} ne peut pas approuver dans {project}. C'est à vous.",
    approverBody: "Les tâches finies attendent votre accord avant d'être terminées.",
    approverTasksBody: {
      one: '{n} tâche attend votre approbation',
      other: '{n} tâches attendent votre approbation',
    },
    approverTaskTitle: '{task} attend votre approbation',
    sentBackTitle: '{actor} a renvoyé {task}',
  },
  de: {
    someone: 'Jemand',
    aTask: 'eine Aufgabe',
    anotherStatus: 'einen anderen Status',
    due: 'Fällig {date}',
    quote: '„{excerpt}“',
    quotedBody: '{task}: {quote}',
    ruleVia: 'Regel „{rule}“',
    ruleAssignedTitle: 'Eine Regel hat dir eine Aufgabe zugewiesen',
    ruleMovedTitle: '{task} wurde auf {status} gesetzt',
    ruleCompletedTitle: '{task} wurde erledigt',
    assignedTitle: '{actor} hat dir eine Aufgabe zugewiesen',
    mentionedTitle: '{actor} hat dich erwähnt',
    repliedTitle: '{actor} hat dir geantwortet',
    commentedTitle: '{actor} hat {task} kommentiert',
    movedTitle: '{actor} hat {task} auf {status} gesetzt',
    completedTitle: '{actor} hat {task} erledigt',
    addedTitle: '{actor} hat dich zu {project} hinzugefügt',
    addedRole: 'Deine Rolle: {role}.',
    openTasks: { one: '{n} offene Aufgabe.', other: '{n} offene Aufgaben.' },
    roles: { owner: 'Inhaber', member: 'Mitglied', viewer: 'Betrachter' },
    ownerTitle: '{actor} hat dich zum Inhaber von {project} gemacht',
    ownerBody: 'Du verwaltest jetzt Mitglieder und Einstellungen.',
    joinedTitle: '{actor} ist jetzt bei Karyavali',
    joinedTaskBody: '{task} ist jetzt für sie sichtbar.',
    joinedProjectBody: 'Ist jetzt in {project}.',
    dueTomorrow: '{task} ist morgen fällig',
    dueAt: '{task} ist um {time} fällig',
    dueToday: '{task} ist heute fällig',
    nudgedTitle: '{actor} hat dich erinnert',
    nudgedTasksBody: { one: '{n} Aufgabe in {project}', other: '{n} Aufgaben in {project}' },
    nudgedTasksMixedBody: { one: '{n} Aufgabe', other: '{n} Aufgaben' },
    movedTasksTitle: {
      one: '{actor} hat {n} Aufgabe nach {status} verschoben',
      other: '{actor} hat {n} Aufgaben nach {status} verschoben',
    },
    movedTasksMixedTitle: {
      one: '{actor} hat den Status von {n} Aufgabe geändert',
      other: '{actor} hat den Status von {n} Aufgaben geändert',
    },
    completedTasksTitle: {
      one: '{actor} hat {n} Aufgabe erledigt',
      other: '{actor} hat {n} Aufgaben erledigt',
    },
    assignedTasksTitle: {
      one: '{actor} hat dir {n} Aufgabe zugewiesen',
      other: '{actor} hat dir {n} Aufgaben zugewiesen',
    },
    approvedTitle: '{actor} hat {task} freigegeben',
    approvedTasksTitle: {
      one: '{actor} hat {n} Aufgabe freigegeben',
      other: '{actor} hat {n} Aufgaben freigegeben',
    },
    approvalAskedTitle: '{actor} ist fertig mit {task}',
    approvalAskedBody: 'Wartet auf deine Freigabe',
    approvalAskedTasksTitle: {
      one: '{actor} ist mit {n} Aufgabe fertig',
      other: '{actor} ist mit {n} Aufgaben fertig',
    },
    approverTitle: 'Du gibst jetzt Aufgaben in {project} frei',
    approverProjectsTitle: {
      one: 'Du gibst jetzt Aufgaben in {project} und {n} weiteren Projekt frei',
      other: 'Du gibst jetzt Aufgaben in {project} und {n} weiteren Projekten frei',
    },
    approverOwnerTitle: '{name} kann in {project} nichts freigeben. Das machst du.',
    approverBody: 'Fertige Aufgaben warten auf dich, bevor sie erledigt sind.',
    approverTasksBody: {
      one: '{n} Aufgabe wartet auf deine Freigabe',
      other: '{n} Aufgaben warten auf deine Freigabe',
    },
    approverTaskTitle: '{task} wartet auf deine Freigabe',
    sentBackTitle: '{actor} hat {task} zurückgegeben',
  },
};

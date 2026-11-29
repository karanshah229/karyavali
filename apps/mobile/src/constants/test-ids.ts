/**
 * Stable testIDs for E2E (Maestro) and component tests. Convention: `<screen>.<element>`, kebab-case.
 * The e2e agent writes flows against these names: rename only with a matching flow change.
 *
 * Dynamic ids (rows) are functions; the argument is sanitised to kebab-case.
 *
 * Tabs are native (expo-router NativeTabs) and take no testID: tap them by label
 * ("My Tasks", "Projects", "Search").
 */

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const TestIds = {
  /** O1 Welcome */
  welcome: {
    screen: 'onboarding-welcome.screen',
    title: 'onboarding-welcome.title',
    termsLink: 'onboarding-welcome.terms-link',
    privacyLink: 'onboarding-welcome.privacy-link',
    continue: 'onboarding-welcome.continue',
  },
  /** O2 Phone number */
  phone: {
    screen: 'onboarding-phone.screen',
    title: 'onboarding-phone.title',
    countryButton: 'onboarding-phone.country-button',
    numberInput: 'onboarding-phone.number-input',
    error: 'onboarding-phone.error',
    /** "Send code" */
    continue: 'onboarding-phone.continue',
  },
  /** O3 Country picker (used by O2 and P4) */
  country: {
    screen: 'onboarding-country.screen',
    searchInput: 'onboarding-country.search-input',
    cancel: 'onboarding-country.cancel',
    empty: 'onboarding-country.empty',
    /** Row by ISO region code, e.g. countryRow('IN') -> onboarding-country.row-in */
    row: (region: string) => `onboarding-country.row-${slug(region)}`,
  },
  /** O4 Enter code */
  code: {
    screen: 'onboarding-code.screen',
    title: 'onboarding-code.title',
    sentTo: 'onboarding-code.sent-to',
    change: 'onboarding-code.change',
    /** The single hidden TextInput behind the 6 boxes: type the code here. */
    codeInput: 'onboarding-code.code-input',
    /** Status line: "Checking…" or an error message. */
    status: 'onboarding-code.status',
    resend: 'onboarding-code.resend',
    sendNewCode: 'onboarding-code.send-new-code',
  },
  /** O5 Your profile */
  profileSetup: {
    screen: 'onboarding-profile.screen',
    title: 'onboarding-profile.title',
    avatar: 'onboarding-profile.avatar',
    photoButton: 'onboarding-profile.photo-button',
    nameInput: 'onboarding-profile.name-input',
    nameError: 'onboarding-profile.name-error',
    done: 'onboarding-profile.done',
  },
  /** Photo menu (O5 and P2) */
  photoMenu: {
    sheet: 'photo-menu.sheet',
    takePhoto: 'photo-menu.take-photo',
    choosePhoto: 'photo-menu.choose-photo',
    removePhoto: 'photo-menu.remove-photo',
    cancel: 'photo-menu.cancel',
  },
  /** Session bootstrap (after sign-in, before the shell) */
  session: {
    settingUp: 'session.setting-up',
    error: 'session.error',
    retry: 'session.retry',
    signOut: 'session.sign-out',
  },
  /** Tab-root header */
  header: {
    profileButton: 'header.profile-button',
  },
  /** T1 My Tasks (M0 empty) */
  myTasks: {
    screen: 'my-tasks.screen',
    emptyTitle: 'my-tasks.empty-title',
  },
  /** J1 Projects */
  projects: {
    screen: 'projects.screen',
    list: 'projects.list',
    skeleton: 'projects.skeleton',
    stillLoading: 'projects.still-loading',
    emptyTitle: 'projects.empty-title',
    /** Row by project id, e.g. projectRow('personal_abc') -> projects.row-personal-abc */
    row: (projectId: string) => `projects.row-${slug(projectId)}`,
    /** The Personal project row, whatever the pid. */
    personalRow: 'projects.row-personal',
  },
  /** X1 Search (M0 placeholder) */
  search: {
    screen: 'search.screen',
    emptyTitle: 'search.empty-title',
  },
  /** P1 Profile and settings */
  profile: {
    screen: 'profile.screen',
    done: 'profile.done',
    headerCard: 'profile.header-card',
    name: 'profile.name',
    phone: 'profile.phone',
    peopleRow: 'profile.people-row',
    appearanceRow: 'profile.appearance-row',
    aboutRow: 'profile.about-row',
    signOut: 'profile.sign-out',
    signOutConfirm: 'profile.sign-out-confirm',
    signOutCancel: 'profile.sign-out-cancel',
    signOutBlocked: 'profile.sign-out-blocked',
  },
  /** P2 Edit profile */
  editProfile: {
    screen: 'edit-profile.screen',
    avatar: 'edit-profile.avatar',
    photoButton: 'edit-profile.photo-button',
    nameInput: 'edit-profile.name-input',
    nameError: 'edit-profile.name-error',
    phoneRow: 'edit-profile.phone-row',
    photoError: 'edit-profile.photo-error',
    cancel: 'edit-profile.cancel',
    save: 'edit-profile.save',
  },
  /** P3 People */
  people: {
    screen: 'people.screen',
    addButton: 'people.add-button',
    searchInput: 'people.search-input',
    list: 'people.list',
    permissionCard: 'people.permission-card',
    allowContacts: 'people.allow-contacts',
    addByPhone: 'people.add-by-phone',
    openSettings: 'people.open-settings',
    limitedRow: 'people.limited-row',
    chooseMore: 'people.choose-more',
    sectionOn: 'people.section-on',
    sectionNotOn: 'people.section-not-on',
    checking: 'people.checking',
    skeleton: 'people.skeleton',
    matchError: 'people.match-error',
    retry: 'people.retry',
    noneOnApp: 'people.none-on-app',
    offline: 'people.offline',
    emptyTitle: 'people.empty-title',
    refresh: 'people.refresh',
    /** Row by E.164 number, e.g. peopleRow('+919000000001') -> people.row-919000000001 */
    row: (phoneE164: string) => `people.row-${slug(phoneE164)}`,
  },
  /** P4 Add by phone number */
  addPerson: {
    screen: 'add-person.screen',
    countryButton: 'add-person.country-button',
    numberInput: 'add-person.number-input',
    nameInput: 'add-person.name-input',
    error: 'add-person.error',
    duplicate: 'add-person.duplicate',
    duplicateShow: 'add-person.duplicate-show',
    cancel: 'add-person.cancel',
    add: 'add-person.add',
  },
  /** P5 Appearance */
  appearance: {
    screen: 'appearance.screen',
    system: 'appearance.option-system',
    light: 'appearance.option-light',
    dark: 'appearance.option-dark',
  },
  /** P6 About */
  about: {
    screen: 'about.screen',
    version: 'about.version',
    sourceCode: 'about.source-code',
    privacy: 'about.privacy',
    terms: 'about.terms',
  },
} as const;

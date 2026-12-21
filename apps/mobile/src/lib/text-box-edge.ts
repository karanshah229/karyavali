/**
 * Marks a View that draws the edge of the text box inside it (the search field, the task notes
 * box). On web that edge turns `--ring` while the text box has focus (web.css, KD-34), as a bordered
 * text box's own edge does. react-native-web turns `dataSet` into `data-*` attributes; native
 * ignores it.
 */
export const textBoxEdge = { dataSet: { textBox: 'true' } } as object;

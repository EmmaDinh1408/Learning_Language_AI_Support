import type { LocalizedText, Scenario } from "./deviceApi";

const words = (vi: string, en: string): LocalizedText => ({ vi, en });

function template(id: string, title: LocalizedText, question: LocalizedText,
                  options: [string, LocalizedText][], followup: LocalizedText, end: string[]): Scenario {
  return {
    id, ...title, question, followup, end,
    options: options.map(([card, reply], index) => ({
      id: card, branches: [{ id: `reply-${index + 1}`, ...reply }],
    })),
  };
}

export const scenarioLibrary = [
  template("ask-for-help", words("Nhờ người lớn giúp", "Ask a grown-up for help"),
    words("Khi cần giúp, con muốn chọn thẻ nào?", "When you need help, which card would you like to choose?"),
    [["help", words("Con đã chọn Giúp con.", "You chose Help me.")],
     ["rest", words("Con có thể nghỉ một chút.", "You can take a break.")]],
    words("Con muốn nói tiếp hay dừng tập?", "Would you like to try another word or stop?"), ["help", "stop"]),
  template("ask-for-the-bathroom", words("Xin đi vệ sinh", "Ask to use the bathroom"),
    words("Con muốn đi vệ sinh. Con có thể chọn thẻ nào?", "You want to use the bathroom. Which card could you choose?"),
    [["bathroom", words("Con đã chọn Nhà vệ sinh.", "You chose Bathroom.")],
     ["help", words("Con cũng có thể nhờ người lớn giúp.", "You can ask a grown-up for help, too.")]],
    words("Con có thể chọn Nhà vệ sinh hoặc dừng tập.", "You can choose Bathroom or stop practicing."), ["bathroom", "stop"]),
  template("say-no", words("Nói không và xin dừng", "Say no and ask to stop"),
    words("Con không muốn tiếp tục. Con muốn chọn thẻ nào?", "You don't want to continue. Which card would you like to choose?"),
    [["no", words("Con có thể nói Không.", "You can say No.")],
     ["stop", words("Con có thể nói Dừng lại.", "You can say Stop.")]],
    words("Con muốn nghỉ hay dừng ở đây?", "Would you like a break or to stop here?"), ["rest", "stop"]),
  template("choose-a-drink", words("Chọn đồ uống", "Choose a drink"),
    words("Con muốn chọn đồ uống nào?", "Which drink would you like?"),
    [["water", words("Con đã chọn Nước.", "You chose Water.")],
     ["milk", words("Con đã chọn Sữa.", "You chose Milk.")]],
    words("Con muốn tiếp tục hay dừng tập?", "Would you like to continue or stop practicing?"), ["yes", "stop"]),
];

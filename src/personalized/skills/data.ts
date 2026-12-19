// Đề luyện Writing/Speaking do ToeicLab tự biên soạn. Không phải đề TOEIC chính thức.
// Cấu trúc và thời gian theo mô tả công khai của ETS (ets.org/toeic, TOEIC Speaking & Writing).
export const provenance =
  'ToeicLab original practice content (self-authored, not an official TOEIC test)';
export type WritingType =
  'picture-sentence' | 'email-response' | 'opinion-essay';
export type WritingTask = {
  id: string;
  type: WritingType;
  title: string;
  instructions: string;
  prompt: string;
  keywords?: [string, string];
  picture?: { description: string };
  timeLimitSeconds: number;
  minWords: number;
  maxWords: number;
  difficulty: 'easy' | 'medium' | 'hard';
  tips: string[];
  reference: { text: string; notes: string };
};
const pic = (
  id: string,
  keywords: [string, string],
  description: string,
  text: string,
  notes: string,
): WritingTask => ({
  id,
  type: 'picture-sentence',
  title: 'Viết một câu theo hình: ' + keywords.join(' / '),
  instructions:
    'Viết MỘT câu dựa trên bức tranh. Dùng cả hai từ khóa; có thể đổi dạng từ (số ít/số nhiều, chia thì) nhưng không đổi từ loại.',
  prompt: 'Dùng hai từ khóa để mô tả bức tranh.',
  keywords,
  picture: { description },
  timeLimitSeconds: 480,
  minWords: 5,
  maxWords: 40,
  difficulty: 'easy',
  tips: [
    'Dùng cả hai từ khóa trong một câu hoàn chỉnh.',
    'Kiểm tra chia động từ và mạo từ trước khi nộp.',
  ],
  reference: { text, notes },
});
export const writingTasks: WritingTask[] = [
  pic(
    'wp-01',
    ['bicycle', 'repair'],
    'Một thợ máy đang sửa một chiếc xe đạp trong xưởng.',
    'A mechanic is repairing a bicycle in the workshop.',
    'Hiện tại tiếp diễn mô tả hành động trong tranh.',
  ),
  pic(
    'wp-02',
    ['meeting', 'because'],
    'Nhiều người ngồi quanh bàn họp, một người đang chỉ vào bảng thuyết trình.',
    'The staff are attending a meeting because the manager wants to discuss the new schedule.',
    'Từ khóa because nối hai mệnh đề; mệnh đề sau nêu lý do.',
  ),
  pic(
    'wp-03',
    ['luggage', 'while'],
    'Hành khách xếp hàng ở sân bay, một người kéo vali.',
    'A traveler is pulling her luggage while she waits in line.',
    'while nối hai hành động diễn ra đồng thời.',
  ),
  {
    id: 'we-01',
    type: 'email-response',
    title: 'Trả lời email: đổi lịch họp',
    instructions:
      'Đọc email và viết thư trả lời. Trả lời mọi yêu cầu trong email, ít nhất ba câu.',
    prompt:
      'From: Hana Kim\nTo: Customer Service\nSubject: Delivery change\n\nMy order was supposed to arrive on Monday, but I will be away that day. Can you deliver it on Wednesday instead? Also, please tell me if there is an extra charge.\n\nDirections: Respond to the e-mail. In your e-mail, ask TWO questions and make ONE request.',
    timeLimitSeconds: 600,
    minWords: 40,
    maxWords: 200,
    difficulty: 'medium',
    tips: [
      'Mở đầu bằng lời chào và lý do viết thư.',
      'Đánh dấu rõ hai câu hỏi và một yêu cầu.',
      'Kết thư lịch sự.',
    ],
    reference: {
      text: 'Dear Ms. Kim,\n\nThank you for contacting us. We can change your delivery to Wednesday. Could you tell us what time you will be home? Is there someone who can sign for the package if you are late? There is no extra charge for this change. Please confirm your new address by e-mail before Tuesday.\n\nBest regards,\nCustomer Service',
      notes:
        'Có hai câu hỏi (what time, someone to sign) và một yêu cầu (confirm the address).',
    },
  },
  {
    id: 'we-02',
    type: 'email-response',
    title: 'Trả lời email: yêu cầu thông tin khóa học',
    instructions: 'Đọc email và viết thư trả lời, ít nhất ba câu.',
    prompt:
      'From: Daniel Ortiz\nTo: Training Office\nSubject: Business English course\n\nI am interested in your evening Business English course. When does the next class start, and how much is the fee? I work until six, so I need to know whether late registration is possible.\n\nDirections: Respond to the e-mail. In your e-mail, give TWO pieces of information and ask ONE question.',
    timeLimitSeconds: 600,
    minWords: 40,
    maxWords: 200,
    difficulty: 'medium',
    tips: [
      'Trả lời từng ý trong email gốc.',
      'Dùng liên từ để nối ý (and, however, so).',
    ],
    reference: {
      text: 'Dear Mr. Ortiz,\n\nThank you for your interest in our course. The next class starts on March 4, and the fee is $250. Classes begin at 7:00 P.M., so you will have time after work. Late registration is possible until the first week. Would you like us to reserve a seat for you?\n\nSincerely,\nTraining Office',
      notes:
        'Hai thông tin (ngày bắt đầu, học phí) và một câu hỏi (reserve a seat).',
    },
  },
  {
    id: 'wo-01',
    type: 'opinion-essay',
    title: 'Bài luận: làm việc từ xa',
    instructions:
      'Nêu và giải thích quan điểm của bạn. Viết ít nhất 300 từ, có luận điểm, lý do và ví dụ.',
    prompt:
      'Some companies let employees work from home. Do you think this is a good idea? Give reasons and examples to support your opinion.',
    timeLimitSeconds: 1800,
    minWords: 300,
    maxWords: 600,
    difficulty: 'hard',
    tips: [
      'Mở bài nêu rõ quan điểm.',
      'Mỗi đoạn thân bài một lý do kèm ví dụ.',
      'Kết bài nhắc lại quan điểm.',
    ],
    reference: {
      text: 'I believe that working from home is a good idea for most companies. First, it saves time. Employees who do not commute can start work earlier and feel less tired. For example, a colleague of mine used to spend two hours on the train every day; at home, she uses that time to finish projects.\n\nSecond, it helps companies reduce costs. Smaller offices need less rent and electricity, and the savings can be used for training.\n\nHowever, working from home has limits. Some tasks need teamwork in person, so companies should ask staff to visit the office once or twice a week.\n\nIn conclusion, flexible work is beneficial when it is combined with regular meetings.',
      notes:
        'Bài mẫu rút gọn (khoảng 150 từ) để minh họa cấu trúc; bài thật cần tối thiểu 300 từ.',
    },
  },
  {
    id: 'wo-02',
    type: 'opinion-essay',
    title: 'Bài luận: học ngoại ngữ ở công ty',
    instructions: 'Nêu và giải thích quan điểm của bạn. Viết ít nhất 300 từ.',
    prompt:
      'Should companies pay for their employees to study a foreign language? Explain your opinion with reasons and examples.',
    timeLimitSeconds: 1800,
    minWords: 300,
    maxWords: 600,
    difficulty: 'hard',
    tips: [
      'Cân nhắc cả lợi ích cho nhân viên lẫn công ty.',
      'Dùng từ nối: first, in addition, however, therefore.',
    ],
    reference: {
      text: 'Yes, companies should pay for language classes because both sides benefit. To begin with, employees who speak another language can communicate with international clients. For instance, a sales team that speaks English can negotiate contracts without an interpreter.\n\nIn addition, training increases loyalty. Workers who feel supported are more likely to stay, which reduces hiring costs.\n\nSome people argue that the cost is too high. However, online courses are now affordable, and companies can limit support to staff who use the language at work.\n\nTherefore, paying for language study is a wise investment.',
      notes: 'Bài mẫu rút gọn; bài thật cần tối thiểu 300 từ.',
    },
  },
];

export type SpeakingType =
  | 'read-aloud'
  | 'describe-picture'
  | 'respond-questions'
  | 'respond-information'
  | 'express-opinion';
export type SpeakingTask = {
  id: string;
  type: SpeakingType;
  etsQuestion: string;
  title: string;
  instructions: string;
  prepSeconds: number;
  readSeconds: number;
  responseSeconds: number;
  text?: string;
  picture?: { description: string };
  script?: string;
  information?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  tips: string[];
  sample: { text: string; notes: string };
};
const s = (
  t: Omit<SpeakingTask, 'readSeconds'> & { readSeconds?: number },
): SpeakingTask => ({ readSeconds: 0, ...t });
export const speakingTasks: SpeakingTask[] = [
  s({
    id: 'sr-01',
    type: 'read-aloud',
    etsQuestion: 'Q1–2',
    title: 'Read a text aloud: thông báo sân bay',
    instructions: 'Chuẩn bị 45 giây, sau đó đọc to đoạn văn trong 45 giây.',
    prepSeconds: 45,
    responseSeconds: 45,
    difficulty: 'easy',
    text: 'Attention, passengers. Flight 208 to Lisbon is now boarding at Gate 12. Please have your boarding pass and passport ready. Passengers traveling with small children may board first.',
    tips: ['Ngắt nghỉ ở dấu câu.', 'Nhấn từ khóa: boarding, Gate 12.'],
    sample: {
      text: 'Đọc nguyên văn, tốc độ đều, rõ từ Lisbon, boarding, passport.',
      notes:
        'Không có bài nói mẫu thay thế; luyện đọc theo ngữ điệu thông báo.',
    },
  }),
  s({
    id: 'sr-02',
    type: 'read-aloud',
    etsQuestion: 'Q1–2',
    title: 'Read a text aloud: quảng cáo',
    instructions: 'Chuẩn bị 45 giây, sau đó đọc to trong 45 giây.',
    prepSeconds: 45,
    responseSeconds: 45,
    difficulty: 'medium',
    text: 'Welcome to Harbor Books, your neighborhood bookstore. This month, all customers who join our reading club will receive a free bookmark and ten percent off their first purchase. Visit us today.',
    tips: ['Chú ý ngữ điệu lên xuống trong liệt kê.'],
    sample: {
      text: 'Đọc nguyên văn, ngữ điệu thân thiện như quảng cáo.',
      notes: 'Chú ý âm /θ/ ở “month” và âm cuối “purchase”.',
    },
  }),
  s({
    id: 'sd-01',
    type: 'describe-picture',
    etsQuestion: 'Q3–4',
    title: 'Describe a picture: văn phòng',
    instructions: 'Chuẩn bị 45 giây, mô tả bức tranh trong 30 giây.',
    prepSeconds: 45,
    responseSeconds: 30,
    difficulty: 'medium',
    picture: {
      description:
        'Hai đồng nghiệp đứng cạnh máy photocopy; một người cầm tập giấy, người kia chỉ vào màn hình. Phía sau là dãy bàn làm việc.',
    },
    tips: ['Nêu bối cảnh trước, rồi hành động chính, rồi chi tiết phụ.'],
    sample: {
      text: 'This picture was taken in an office. Two coworkers are standing next to a copy machine. One of them is holding some papers, and the other is pointing at the screen. In the background, there are several desks.',
      notes: 'Cấu trúc: địa điểm → hành động chính → chi tiết nền.',
    },
  }),
  s({
    id: 'sd-02',
    type: 'describe-picture',
    etsQuestion: 'Q3–4',
    title: 'Describe a picture: chợ ngoài trời',
    instructions: 'Chuẩn bị 45 giây, mô tả bức tranh trong 30 giây.',
    prepSeconds: 45,
    responseSeconds: 30,
    difficulty: 'medium',
    picture: {
      description:
        'Một người bán rau củ đang cân hàng cho khách; nhiều thùng rau xếp trên bàn, trời nắng.',
    },
    tips: ['Dùng hiện tại tiếp diễn và giới từ chỉ vị trí.'],
    sample: {
      text: 'This is an outdoor market. A vendor is weighing some vegetables for a customer. There are many boxes of vegetables on the table, and it looks like a sunny day.',
      notes: 'Dùng “There are...” cho chi tiết nền.',
    },
  }),
  s({
    id: 'sq-01',
    type: 'respond-questions',
    etsQuestion: 'Q5–7',
    title: 'Respond to questions: thói quen mua sắm (1)',
    instructions: 'Chuẩn bị 3 giây, trả lời trong 15 giây.',
    prepSeconds: 3,
    responseSeconds: 15,
    difficulty: 'easy',
    script:
      'Imagine that a market research company is doing a survey about shopping. How often do you go shopping for clothes?',
    tips: ['Trả lời trực tiếp bằng một câu, thêm một chi tiết.'],
    sample: {
      text: 'I usually go shopping for clothes about once a month, mostly on weekends when I have more free time.',
      notes: 'Trả lời + chi tiết ngắn.',
    },
  }),
  s({
    id: 'sq-02',
    type: 'respond-questions',
    etsQuestion: 'Q5–7',
    title: 'Respond to questions: thói quen mua sắm (2)',
    instructions: 'Chuẩn bị 3 giây, trả lời trong 15 giây.',
    prepSeconds: 3,
    responseSeconds: 15,
    difficulty: 'easy',
    script: 'Where do you usually go shopping for clothes?',
    tips: ['Nêu địa điểm và lý do.'],
    sample: {
      text: 'I usually go to a shopping mall near my home because it has many stores in one place.',
      notes: 'Địa điểm + lý do.',
    },
  }),
  s({
    id: 'sq-03',
    type: 'respond-questions',
    etsQuestion: 'Q5–7',
    title: 'Respond to questions: thói quen mua sắm (3)',
    instructions: 'Chuẩn bị 3 giây, trả lời trong 30 giây.',
    prepSeconds: 3,
    responseSeconds: 30,
    difficulty: 'medium',
    script: 'Do you prefer shopping online or in a store? Why?',
    tips: ['Nêu lựa chọn, hai lý do, ví dụ.'],
    sample: {
      text: 'I prefer shopping online. First, it saves time because I do not need to travel. Second, I can compare prices easily. For example, last month I found the same jacket for twenty percent less.',
      notes: 'Lựa chọn → lý do 1 → lý do 2 → ví dụ.',
    },
  }),
  s({
    id: 'si-01',
    type: 'respond-information',
    etsQuestion: 'Q8–10',
    title: 'Respond using information: lịch hội thảo (1)',
    instructions:
      'Đọc thông tin 45 giây. Chuẩn bị 3 giây, trả lời trong 15 giây.',
    prepSeconds: 3,
    readSeconds: 45,
    responseSeconds: 15,
    difficulty: 'medium',
    information:
      'Marketing Workshop — Thursday, May 8\n9:00 Opening remarks (Room A)\n10:00 Social media strategy (Room B)\n12:00 Lunch\n13:30 Customer surveys (Room A)\nRegistration fee: $40',
    script:
      'Hello, I saw the workshop schedule. What time does the session on social media strategy begin, and where is it?',
    tips: ['Trả lời đúng thông tin trong lịch.'],
    sample: {
      text: 'The session on social media strategy begins at ten o’clock, and it will be in Room B.',
      notes: 'Trả lời đủ hai ý: giờ và phòng.',
    },
  }),
  s({
    id: 'si-02',
    type: 'respond-information',
    etsQuestion: 'Q8–10',
    title: 'Respond using information: lịch hội thảo (2)',
    instructions:
      'Đọc thông tin 45 giây. Chuẩn bị 3 giây, trả lời trong 30 giây.',
    prepSeconds: 3,
    readSeconds: 45,
    responseSeconds: 30,
    difficulty: 'hard',
    information:
      'Marketing Workshop — Thursday, May 8\n9:00 Opening remarks (Room A)\n10:00 Social media strategy (Room B)\n12:00 Lunch\n13:30 Customer surveys (Room A)\nRegistration fee: $40',
    script:
      'I can only attend in the afternoon. Could you tell me what is scheduled after lunch, and how much the registration fee is?',
    tips: ['Chỉ nêu mục buổi chiều và phí.'],
    sample: {
      text: 'After lunch, there is one session, customer surveys, at one thirty in Room A. The registration fee is forty dollars for the whole workshop.',
      notes: 'Chỉ lấy thông tin buổi chiều theo yêu cầu.',
    },
  }),
  s({
    id: 'so-01',
    type: 'express-opinion',
    etsQuestion: 'Q11',
    title: 'Express an opinion: làm việc nhóm',
    instructions: 'Chuẩn bị 45 giây, trả lời trong 60 giây.',
    prepSeconds: 45,
    responseSeconds: 60,
    difficulty: 'hard',
    script:
      'Some people prefer working in a team, while others prefer working alone. Which do you prefer? Give reasons for your opinion.',
    tips: [
      'Nêu quan điểm ngay câu đầu.',
      'Hai lý do kèm ví dụ, kết luận một câu.',
    ],
    sample: {
      text: 'I prefer working in a team. First, team members share ideas, so problems are solved faster. For example, in my last project, a colleague suggested a simpler method that saved us two days. Second, working with others keeps me motivated. Therefore, I think teamwork is more effective for most tasks.',
      notes: 'Quan điểm → lý do 1 + ví dụ → lý do 2 → kết luận.',
    },
  }),
];

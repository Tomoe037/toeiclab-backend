// Bài học ngữ pháp TOEIC do ToeicLab tự biên soạn. Thứ tự đồng bộ với taxonomy `grammar` trong bank.ts.
export type Lesson = {
  topic: string;
  title: string;
  titleVi: string;
  priority: boolean;
  summary: string;
  theory: string[];
  formulas: string[];
  examples: { en: string; vi: string }[];
  mistakes: string[];
  tips: string[];
  related: string[];
};
const L = (
  topic: string,
  title: string,
  titleVi: string,
  priority: boolean,
  summary: string,
  theory: string[],
  formulas: string[],
  examples: [string, string][],
  mistakes: string[],
  tips: string[],
  related: string[],
): Lesson => ({
  topic,
  title,
  titleVi,
  priority,
  summary,
  theory,
  formulas,
  examples: examples.map(([en, vi]) => ({ en, vi })),
  mistakes,
  tips,
  related,
});
export const lessons: Lesson[] = [
  L(
    'nouns',
    'Nouns',
    'Danh từ',
    true,
    'Nhận biết danh từ qua vị trí và hậu tố, phân biệt đếm được / không đếm được.',
    [
      'Danh từ đứng sau mạo từ (a, the), tính từ sở hữu (my, their), tính từ và giới từ.',
      'Hậu tố thường gặp: -tion, -ment, -ness, -ity, -er/-or (người), -ance/-ence.',
      'Danh từ không đếm được (information, equipment, advice) không thêm -s và không dùng “a”.',
    ],
    ['a/the + (adj) + N', 'Possessive + N', 'Preposition + N'],
    [
      [
        'Please submit your application by Friday.',
        'Vui lòng nộp đơn xin việc trước thứ Sáu.',
      ],
      ['The company bought new equipment.', 'Công ty đã mua thiết bị mới.'],
    ],
    [
      'Thêm -s cho danh từ không đếm được (informations, equipments).',
      'Nhầm danh từ chỉ người (employee) với chỉ việc/trạng thái (employment).',
    ],
    [
      'Thấy “your/their/the” đứng trước chỗ trống → ưu tiên danh từ.',
      'Nếu có động từ số nhiều đứng sau, chủ ngữ cần danh từ số nhiều chỉ người/vật.',
    ],
    ['word-forms', 'adjectives'],
  ),
  L(
    'pronouns',
    'Pronouns',
    'Đại từ',
    false,
    'Chọn đúng dạng đại từ: chủ ngữ, tân ngữ, sở hữu, phản thân.',
    [
      'Chủ ngữ: I, he, she, they. Tân ngữ: me, him, her, them.',
      'Tính từ sở hữu (my, their) đứng trước danh từ; đại từ sở hữu (mine, theirs) đứng một mình.',
      'Đại từ phản thân (herself, themselves) dùng khi chủ ngữ và tân ngữ là cùng một người/vật.',
    ],
    [
      'Subject + V',
      'V/Prep + Object',
      'Possessive adj + N',
      'Subject + V + reflexive',
    ],
    [
      ['She introduced herself to the team.', 'Cô ấy tự giới thiệu với nhóm.'],
      [
        'Their payments are due Friday.',
        'Các khoản thanh toán của họ đến hạn vào thứ Sáu.',
      ],
    ],
    [
      'Dùng “their” thay “theirs” trước danh từ (hoặc ngược lại).',
      'Dùng “her” thay “herself” khi chủ ngữ và tân ngữ trùng nhau.',
    ],
    ['Có danh từ ngay sau chỗ trống → chọn tính từ sở hữu.'],
    ['nouns'],
  ),
  L(
    'adjectives',
    'Adjectives',
    'Tính từ',
    true,
    'Tính từ bổ nghĩa cho danh từ hoặc đứng sau động từ nối (be, become, seem).',
    [
      'Vị trí: trước danh từ hoặc sau be/become/seem/remain.',
      'Hậu tố: -ful, -ous, -ive, -able, -al, -ic, -ent/-ant.',
      'Phân biệt -ed (cảm nhận / bị động) và -ing (gây ra cảm giác).',
    ],
    ['(a/the) + Adj + N', 'be/become/seem + Adj'],
    [
      ['The final report was reviewed.', 'Báo cáo cuối cùng đã được xem xét.'],
      [
        'Mr. Park is responsible for training.',
        'Ông Park chịu trách nhiệm về việc đào tạo.',
      ],
    ],
    [
      'Dùng trạng từ sau động từ be (is responsibly).',
      'Nhầm qualified (đủ điều kiện) với qualifying.',
    ],
    [
      'Chỗ trống trước danh từ, không có “the + N” khác chen giữa → tính từ.',
      'Sau “is/are” và không có tân ngữ → thử tính từ trước.',
    ],
    ['adverbs', 'word-forms'],
  ),
  L(
    'adverbs',
    'Adverbs',
    'Trạng từ',
    true,
    'Trạng từ (thường -ly) bổ nghĩa cho động từ, tính từ, trạng từ khác hoặc cả câu.',
    [
      'Vị trí: trước/sau động từ, trước tính từ, đầu hoặc cuối câu.',
      'Không bổ nghĩa cho danh từ (đó là việc của tính từ).',
      'Một số trạng từ không có -ly: fast, late, hard, early.',
    ],
    ['S + Adv + V', 'Adv + Adj / V3', 'V + O + Adv'],
    [
      ['Sales have increased steadily.', 'Doanh số tăng đều đặn.'],
      ['The flight was slightly delayed.', 'Chuyến bay bị hoãn nhẹ.'],
    ],
    [
      'Dùng tính từ để bổ nghĩa cho động từ (increase steady).',
      'Cho rằng mọi từ -ly đều là trạng từ (friendly là tính từ).',
    ],
    ['Nếu bỏ chỗ trống mà câu vẫn đủ nghĩa → rất có thể là trạng từ.'],
    ['adjectives', 'word-forms'],
  ),
  L(
    'verbs',
    'Verbs',
    'Động từ',
    true,
    'Chọn dạng động từ đúng sau trợ động từ, modal và “to”.',
    [
      'Sau modal (will, can, must, should) và “to”: động từ nguyên mẫu.',
      'Câu cần có một động từ chia theo chủ ngữ và thì.',
      'Nhiều động từ đi với giới từ/tân ngữ cố định: enable + O + to V.',
    ],
    ['Modal + V(bare)', 'to + V(bare)', 'S + V(chia)'],
    [
      [
        'The committee will consider the proposal.',
        'Ủy ban sẽ xem xét đề xuất.',
      ],
      ['Employees must record their hours.', 'Nhân viên phải ghi lại giờ làm.'],
    ],
    [
      'Thêm -s/-ed sau modal hoặc “to”.',
      'Thiếu động từ chính trong câu (chỉ có V-ing / V3).',
    ],
    ['Thấy “will/must/to” ngay trước chỗ trống → chọn dạng nguyên mẫu.'],
    ['tenses', 'infinitives'],
  ),
  L(
    'tenses',
    'Tenses',
    'Các thì',
    true,
    'Xác định thì dựa vào dấu hiệu thời gian.',
    [
      'Hiện tại đơn: thói quen, lịch cố định; sau if/when/who cho tương lai.',
      'Hiện tại hoàn thành: since, for, already, yet, recently.',
      'Quá khứ đơn: yesterday, last year, ago. Quá khứ hoàn thành: before/by the time + quá khứ.',
      'Tương lai: will, next week, tomorrow, by + mốc tương lai.',
    ],
    ['have/has + V3', 'had + V3', 'will + V', 'had been + V-ing'],
    [
      [
        'Since last year, the company has expanded.',
        'Từ năm ngoái công ty đã mở rộng.',
      ],
      [
        'We will mail the catalog next Monday.',
        'Chúng tôi sẽ gửi danh mục vào thứ Hai tới.',
      ],
    ],
    [
      'Dùng quá khứ đơn với since.',
      'Dùng will trong mệnh đề thời gian/điều kiện (if it will rain).',
    ],
    ['Luôn tìm trạng từ chỉ thời gian trước khi nhìn các đáp án.'],
    ['verbs', 'passive-voice'],
  ),
  L(
    'subject-verb-agreement',
    'Subject–Verb Agreement',
    'Hòa hợp chủ ngữ – động từ',
    false,
    'Động từ chia theo chủ ngữ chính, không theo danh từ gần nhất.',
    [
      'The list of products is... (chủ ngữ chính: list).',
      'Each/every/one of + N số ít → động từ số ít.',
      'Neither...nor, either...or: động từ theo danh từ gần động từ nhất.',
    ],
    [
      'Each + N(sing) + V(s)',
      'One of the + N(plural) + V(s)',
      'Neither A nor B + V(theo B)',
    ],
    [
      ['Each order needs a label.', 'Mỗi đơn hàng cần một nhãn.'],
      [
        'Neither the manager nor the assistants are available.',
        'Cả quản lý lẫn trợ lý đều không có mặt.',
      ],
    ],
    ['Chia theo danh từ trong cụm “of ...” (list of products are).'],
    ['Gạch bỏ cụm giới từ đứng giữa chủ ngữ và động từ.'],
    ['verbs'],
  ),
  L(
    'passive-voice',
    'Passive Voice',
    'Câu bị động',
    true,
    'Chủ ngữ chịu tác động của hành động: be + V3.',
    [
      'Công thức: be (chia theo thì) + V3/ed (+ by + tác nhân).',
      'Dùng khi tác nhân không quan trọng hoặc không rõ.',
      'Động từ nội động (arrive, happen) không có bị động.',
    ],
    ['S + be + V3 (+ by O)', 'will be + V3', 'has/have been + V3'],
    [
      [
        'All invoices must be paid before month-end.',
        'Mọi hóa đơn phải được thanh toán trước cuối tháng.',
      ],
      [
        'Ms. Tanaka was promoted last year.',
        'Bà Tanaka được thăng chức năm ngoái.',
      ],
    ],
    [
      'Dùng V-ing sau be khi nghĩa bị động.',
      'Dùng bị động với động từ nội động.',
    ],
    [
      'Sau chỗ trống không có tân ngữ và chủ ngữ là vật/người bị tác động → nghĩ đến bị động.',
    ],
    ['tenses', 'participles'],
  ),
  L(
    'infinitives',
    'Infinitives',
    'Động từ nguyên mẫu có to',
    false,
    'to + V đi sau một số động từ và chỉ mục đích.',
    [
      'plan, hope, decide, agree, expect, need + to V.',
      'be encouraged/required/asked + to V.',
      'Chỉ mục đích: To obtain details, visit our website.',
    ],
    ['plan/decide/need + to V', 'be + V3 + to V', 'To V, S + V'],
    [
      [
        'The firm plans to open a second office.',
        'Hãng dự định mở văn phòng thứ hai.',
      ],
    ],
    ['Dùng V-ing sau plan/decide/hope.'],
    ['Học theo cụm động từ: mỗi động từ đi kèm một dạng cố định.'],
    ['gerunds', 'verbs'],
  ),
  L(
    'gerunds',
    'Gerunds',
    'Danh động từ (V-ing)',
    false,
    'V-ing làm danh từ; đi sau giới từ và một số động từ.',
    [
      'Sau giới từ: for, of, in, about, before, after + V-ing.',
      'enjoy, consider, avoid, finish, suggest + V-ing.',
      'look forward to + V-ing (to là giới từ).',
    ],
    [
      'Prep + V-ing',
      'consider/avoid/finish + V-ing',
      'look forward to + V-ing',
    ],
    [
      ['Thank you for informing us.', 'Cảm ơn bạn đã thông báo cho chúng tôi.'],
      [
        'He is considering extending the contract.',
        'Ông ấy đang cân nhắc gia hạn hợp đồng.',
      ],
    ],
    [
      'Dùng nguyên mẫu sau giới từ (for inform).',
      'Dùng to V sau consider/avoid.',
    ],
    ['Thấy giới từ ngay trước chỗ trống → V-ing hoặc danh từ.'],
    ['infinitives'],
  ),
  L(
    'participles',
    'Participles',
    'Phân từ',
    false,
    'V-ing (chủ động) và V3 (bị động) dùng như tính từ hoặc rút gọn mệnh đề.',
    [
      'V3 = bị tác động: the delayed shipment (lô hàng bị hoãn).',
      'V-ing = chủ động: employees attending the workshop.',
      'Phân biệt: interested / interesting, satisfied / satisfying.',
    ],
    ['N + V-ing (chủ động)', 'N + V3 (bị động)', 'V3 + N'],
    [
      [
        'The delayed shipment will arrive Thursday.',
        'Lô hàng bị hoãn sẽ đến vào thứ Năm.',
      ],
    ],
    ['Nhầm -ed và -ing khi bổ nghĩa cho danh từ.'],
    ['Hỏi: danh từ “gây ra” hay “chịu” hành động? Gây ra → V-ing; chịu → V3.'],
    ['passive-voice', 'adjectives'],
  ),
  L(
    'prepositions',
    'Prepositions',
    'Giới từ',
    true,
    'Giới từ chỉ thời gian, nơi chốn và các cụm cố định.',
    [
      'Thời gian: at + giờ, on + ngày, in + tháng/năm, by + hạn chót, during + khoảng thời gian, within + trong vòng.',
      'Cụm cố định: in charge of, responsible for, interested in, depend on.',
      'Giới từ + danh từ/V-ing; không đi với mệnh đề (đó là liên từ).',
    ],
    ['at/on/in + time', 'by + deadline', 'during + N', 'in charge of + N'],
    [
      ['The session begins at 9:00 A.M.', 'Buổi học bắt đầu lúc 9 giờ sáng.'],
      ['Please submit it by Friday.', 'Vui lòng nộp chậm nhất vào thứ Sáu.'],
    ],
    [
      'Nhầm during (+ N) với while (+ mệnh đề).',
      'Nhầm by (hạn chót) với until (kéo dài đến lúc).',
    ],
    [
      'Có cụm cố định? Học theo cụm. Có mệnh đề phía sau? Nghĩ đến liên từ thay vì giới từ.',
    ],
    ['conjunctions'],
  ),
  L(
    'conjunctions',
    'Conjunctions',
    'Liên từ',
    true,
    'Nối mệnh đề (although, because, if, unless) hay từ (and, or, but).',
    [
      'Liên từ phụ thuộc + mệnh đề: although, because, since, if, unless, while, when.',
      'Giới từ tương ứng đi với cụm danh từ: despite, because of, during.',
      'Liên từ đẳng lập: and, but, or, so; cặp: both...and, either...or, neither...nor.',
    ],
    ['Although + S + V, S + V', 'Despite + N/V-ing, S + V', 'either A or B'],
    [
      [
        'Although the weather was bad, the event went ahead.',
        'Dù thời tiết xấu, sự kiện vẫn diễn ra.',
      ],
    ],
    [
      'Dùng despite/because of trước mệnh đề.',
      'Dùng although và but trong cùng một câu.',
    ],
    ['Sau chỗ trống có S + V → liên từ; có N/V-ing → giới từ.'],
    ['prepositions', 'conditionals'],
  ),
  L(
    'relative-clauses',
    'Relative Clauses',
    'Mệnh đề quan hệ',
    true,
    'who/which/that/whose bổ nghĩa cho danh từ đứng trước.',
    [
      'who: người (chủ ngữ); whom: người (tân ngữ); which: vật; that: người hoặc vật (không đứng sau dấu phẩy/giới từ).',
      'whose + N: sở hữu.',
      'Có thể rút gọn: employees (who are) attending → employees attending.',
    ],
    ['N(người) + who + V', 'N(vật) + which/that + V', 'N + whose + N + V'],
    [
      [
        'The manager who designed the system won an award.',
        'Quản lý thiết kế hệ thống đã nhận giải.',
      ],
      [
        'Ms. Gomez, whose office is on the third floor, will help.',
        'Bà Gomez, người có văn phòng ở tầng ba, sẽ hỗ trợ.',
      ],
    ],
    ['Dùng who cho vật hoặc which cho người.', 'Dùng that sau dấu phẩy.'],
    ['Sau chỗ trống là danh từ không có mạo từ → thường là whose.'],
    ['participles'],
  ),
  L(
    'conditionals',
    'Conditionals',
    'Câu điều kiện',
    false,
    'If + hiện tại → will; If + quá khứ → would.',
    [
      'Loại 1 (có thể xảy ra): If + hiện tại đơn, will + V.',
      'Loại 2 (không có thật hiện tại): If + quá khứ đơn, would + V.',
      'Loại 3: If + had + V3, would have + V3.',
    ],
    [
      'If + V(s/es), will + V',
      'If + V2, would + V',
      'If + had V3, would have V3',
    ],
    [
      [
        'If the shipment arrives today, we will meet the deadline.',
        'Nếu hàng đến hôm nay, chúng ta sẽ kịp hạn.',
      ],
    ],
    ['Dùng will trong mệnh đề if.'],
    ['Nhìn động từ ở mệnh đề chính (will/would) để xác định loại.'],
    ['tenses', 'conjunctions'],
  ),
  L(
    'comparisons',
    'Comparisons',
    'So sánh',
    false,
    'So sánh hơn (-er / more + than) và so sánh nhất (the -est / the most).',
    [
      'Tính từ ngắn: faster than, the fastest.',
      'Tính từ dài: more experienced than, the most experienced.',
      'as + adj + as: so sánh bằng.',
    ],
    ['adj-er + than', 'more + adj + than', 'the + adj-est / the most + adj'],
    [
      [
        'This printer is faster than the old one.',
        'Máy in này nhanh hơn máy cũ.',
      ],
    ],
    [
      'Dùng more với tính từ ngắn (more fast).',
      'Thiếu “the” trước so sánh nhất.',
    ],
    ['Thấy “than” → so sánh hơn; thấy “the ... in/of” → so sánh nhất.'],
    ['adjectives', 'adverbs'],
  ),
  L(
    'word-forms',
    'Word Forms',
    'Từ loại',
    true,
    'Chọn đúng danh từ / động từ / tính từ / trạng từ theo vị trí trong câu.',
    [
      'Xác định vị trí trước: sau mạo từ/sở hữu → N; trước N → Adj; bổ nghĩa V → Adv; sau modal/to → V.',
      'Học hậu tố: -tion/-ment (N), -ive/-ful/-able (Adj), -ly (Adv), -ize/-ify (V).',
      'Một gốc từ, nhiều dạng: commit → commitment (N) → committed (Adj).',
    ],
    ['Det/Poss + N', 'Adj + N', 'V + Adv', 'to/modal + V'],
    [
      [
        'The company’s commitment to quality is clear.',
        'Cam kết về chất lượng của công ty rất rõ ràng.',
      ],
      [
        'She gave a persuasive presentation.',
        'Cô ấy có bài thuyết trình thuyết phục.',
      ],
    ],
    ['Chọn theo nghĩa quen thuộc mà không xét vị trí ngữ pháp.'],
    [
      'Bước 1: xác định từ loại cần điền. Bước 2: loại đáp án sai từ loại. Bước 3: xét nghĩa.',
    ],
    ['nouns', 'adjectives', 'adverbs'],
  ),
];

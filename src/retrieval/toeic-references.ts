export type ToeicPart = 1 | 2 | 3 | 4 | 5 | 6 | 7;

type GlossaryEntry = {
  sourceUrl: string;
  phonetic?: string;
  meaning: string;
  partOfSpeech: string;
  example: string;
  exampleTranslation: string;
};

export type ToeicReference = {
  id: string;
  part: ToeicPart;
  topic: string;
  topicAliases: readonly string[];
  excerpt: string;
  questionTypes: readonly string[];
  keywords: Readonly<Record<string, number>>;
  formatSource: string;
  glossary?: Readonly<Record<string, GlossaryEntry>>;
};

const etsFormat = 'https://www.ets.org/toeic/about/listening-reading.html';

// Original editorial contexts and relevance scores. ETS is the source for the Part format.
export const toeicReferences: readonly ToeicReference[] = [
  {
    id: 'toeic-p1-photo-actions-v1',
    part: 1,
    topic: 'Hành động trong ảnh',
    topicAliases: ['Hành động', 'Photographs'],
    excerpt:
      'Cụm động từ mô tả tư thế hoặc hành động có thể quan sát trực tiếp trong ảnh.',
    questionTypes: ['Mô tả hành động trong ảnh'],
    keywords: {
      'lean against': 96,
      'leaning against': 96,
      'stack boxes': 94,
      'stacking boxes': 94,
      'sit beside': 90,
    },
    formatSource: etsFormat,
  },
  {
    id: 'toeic-p2-short-responses-v1',
    part: 2,
    topic: 'Hỏi đáp ngắn',
    topicAliases: ['Question Response'],
    excerpt:
      'Cụm từ báo hiệu cần trả lời về thời lượng, thời điểm hoặc vị trí.',
    questionTypes: ['Chọn câu đáp phù hợp'],
    keywords: {
      'how long': 94,
      'where is': 91,
      'what time': 91,
      'when will': 90,
    },
    formatSource: etsFormat,
  },
  {
    id: 'toeic-p3-appointment-changes-v1',
    part: 3,
    topic: 'Thay đổi lịch hẹn',
    topicAliases: ['Lịch hẹn', 'Văn phòng', 'Scheduling'],
    excerpt:
      'Trong hội thoại đổi lịch, người nghe cần xác định lịch mới hoặc hành động tiếp theo.',
    questionTypes: ['Chi tiết hội thoại', 'Hành động tiếp theo'],
    keywords: {
      reschedule: 94,
      'reschedule a meeting': 96,
      rescheduled: 94,
      postpone: 91,
      appointment: 86,
    },
    formatSource: etsFormat,
    glossary: {
      reschedule: {
        sourceUrl:
          'https://dictionary.cambridge.org/dictionary/english/reschedule',
        meaning: 'Đổi thời điểm đã lên lịch.',
        partOfSpeech: 'verb',
        example: 'Could we reschedule the training session for Friday?',
        exampleTranslation:
          'Chúng ta có thể dời buổi đào tạo sang thứ Sáu được không?',
      },
    },
  },
  {
    id: 'toeic-p4-travel-announcements-v1',
    part: 4,
    topic: 'Thông báo đi lại',
    topicAliases: ['Sân bay', 'Travel'],
    excerpt:
      'Trong thông báo của một người nói, thông tin cổng và giờ lên máy bay giúp xác định bước tiếp theo.',
    questionTypes: ['Chi tiết thông báo'],
    keywords: {
      'boarding gate': 95,
      'final call': 93,
      'boarding pass': 86,
      'gate change': 93,
    },
    formatSource: etsFormat,
  },
  {
    id: 'toeic-p5-clauses-v1',
    part: 5,
    topic: 'Liên từ và giới từ',
    topicAliases: ['Ngữ pháp', 'Grammar'],
    excerpt:
      'Dạng điền từ trong câu giúp luyện phân biệt liên từ đứng trước mệnh đề và giới từ đứng trước cụm danh từ.',
    questionTypes: ['Chọn từ phù hợp cấu trúc câu'],
    keywords: { despite: 96, although: 95, 'because of': 94, unless: 91 },
    formatSource: etsFormat,
  },
  {
    id: 'toeic-p6-text-transitions-v1',
    part: 6,
    topic: 'Liên kết đoạn văn',
    topicAliases: ['Text Completion'],
    excerpt:
      'Từ nối giúp xác định mối quan hệ tương phản, bổ sung hoặc kết quả giữa các câu trong đoạn.',
    questionTypes: ['Chọn từ nối theo mạch đoạn văn'],
    keywords: {
      however: 94,
      'in addition': 94,
      therefore: 93,
      furthermore: 92,
    },
    formatSource: etsFormat,
  },
  {
    id: 'toeic-p7-purchase-documents-v1',
    part: 7,
    topic: 'Chứng từ mua hàng',
    topicAliases: ['Tài chính', 'Mua hàng', 'Purchases'],
    excerpt:
      'Biên lai hoặc hóa đơn là ngữ cảnh đọc để xác định thông tin thanh toán và điều kiện đổi trả.',
    questionTypes: ['Tìm chi tiết trong chứng từ'],
    keywords: {
      receipt: 93,
      receipts: 93,
      invoice: 94,
      'issue an invoice': 96,
      'request a refund': 95,
      refund: 89,
      'proof of purchase': 93,
    },
    formatSource: etsFormat,
    glossary: {
      receipt: {
        sourceUrl:
          'https://dictionary.cambridge.org/dictionary/english/receipt',
        phonetic: '/rɪˈsiːt/',
        meaning: 'Biên lai xác nhận đã thanh toán.',
        partOfSpeech: 'noun',
        example: 'Keep the receipt if you plan to return the headset.',
        exampleTranslation: 'Hãy giữ biên lai nếu bạn định trả lại tai nghe.',
      },
    },
  },
  {
    id: 'toeic-p7-schedule-updates-v1',
    part: 7,
    topic: 'Thay đổi lịch hẹn',
    topicAliases: ['Lịch hẹn', 'Văn phòng', 'Scheduling'],
    excerpt:
      'Email đổi lịch là ngữ cảnh đọc phù hợp để tìm thời điểm mới hoặc lý do dời lịch.',
    questionTypes: ['Tìm chi tiết trong email'],
    keywords: {
      reschedule: 82,
      rescheduled: 82,
      postpone: 80,
      appointment: 74,
    },
    formatSource: etsFormat,
  },
];

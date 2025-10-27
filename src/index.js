

// BOT_API_KEY = key, which connects with bot



const express = require("express");
const TelegramBot = require("node-telegram-bot-api");
const bodyParser = require("body-parser");
const dotenv = require("dotenv");
const cors = require("cors");

dotenv.config();

const allowOrigins = [
  "http://localhost:3000",
  "https://impuls-med.kg",
  "https://impuls-med.kg/",
];

const app = express();
app.use(bodyParser.json());
app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Доступ запрещён по CORS"));
      }
    },
    methods: ["POST"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

const TOKEN = process.env.BOT_API_KEY;
const bot = new TelegramBot(TOKEN, { polling: true });

// Хранилище состояний пользователей
const userStates = new Map();
const authorizedUsers = new Set();

const validCredentials = {
  login: "scdjango229101",
  password: "bek229101",
};

// Функция для экранирования специальных символов MarkdownV2
function escapeMarkdown(text) {
  return text.replace(/([_*[\]()~`>#+\-=|{}.!])/g, '\\$1');
}

// Обработчик команды /start
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  startAuthProcess(chatId);
});

// Функция начала процесса авторизации
function startAuthProcess(chatId) {
  if (authorizedUsers.has(chatId)) {
    const opts = {
      reply_markup: {
        inline_keyboard: [
          [{ text: "🔄 Переподключиться", callback_data: "reconnect" }],
          [{ text: "❌ Выйти", callback_data: "logout" }]
        ]
      }
    };
    
    bot.sendMessage(
      chatId,
      "✅ Вы уже авторизованы!\n\nДля переподключения нажмите кнопку ниже:",
      opts
    );
    return;
  }

  userStates.set(chatId, { step: 'awaiting_login' });
  
  const opts = {
    reply_markup: {
      force_reply: true
    }
  };
  
  bot.sendMessage(chatId, "🔐 Для доступа к боту введите логин:", opts);
}

// Обработчик всех сообщений для авторизации
bot.on('message', (msg) => {
  const chatId = msg.chat.id;
  const userState = userStates.get(chatId);
  
  if (!userState || msg.text?.startsWith('/')) return;
  
  if (userState.step === 'awaiting_login') {
    userState.login = msg.text;
    userState.step = 'awaiting_password';
    
    const opts = {
      reply_markup: {
        force_reply: true
      }
    };
    
    bot.sendMessage(chatId, "🔑 Теперь введите пароль:", opts);
    
  } else if (userState.step === 'awaiting_password') {
    const password = msg.text;
    const login = userState.login;

    if (login === validCredentials.login && password === validCredentials.password) {
      authorizedUsers.add(chatId);
      userStates.delete(chatId);
      
      const opts = {
        reply_markup: {
          inline_keyboard: [
            [{ text: "🔄 Переподключиться", callback_data: "reconnect" }],
            [{ text: "❌ Выйти", callback_data: "logout" }]
          ]
        }
      };
      
      bot.sendMessage(
        chatId,
        "✅ Авторизация успешна! Теперь вы будете получать уведомления.\n\nИспользуйте кнопки ниже для управления:",
        opts
      );
    } else {
      userStates.delete(chatId);
      
      const opts = {
        reply_markup: {
          inline_keyboard: [
            [{ text: "🔄 Попробовать снова", callback_data: "retry_auth" }]
          ]
        }
      };
      
      bot.sendMessage(
        chatId,
        "❌ Неверные учетные данные. Попробуйте снова:",
        opts
      );
    }
  }
});

// Обработчик inline кнопок
bot.on('callback_query', (callbackQuery) => {
  const msg = callbackQuery.message;
  const chatId = msg.chat.id;
  const data = callbackQuery.data;

  if (data === 'reconnect') {
    startAuthProcess(chatId);
  } else if (data === 'logout') {
    authorizedUsers.delete(chatId);
    userStates.delete(chatId);
    
    bot.sendMessage(
      chatId,
      "👋 Вы вышли из системы. Для повторного доступа используйте /start"
    );
  } else if (data === 'retry_auth') {
    startAuthProcess(chatId);
  }

  // Ответ на callback для убирания "часиков"
  bot.answerCallbackQuery(callbackQuery.id);
});

// Команда помощи
bot.onText(/\/help/, (msg) => {
  const chatId = msg.chat.id;
  
  const opts = {
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔄 Авторизация", callback_data: "reconnect" }],
        [{ text: "❌ Выйти", callback_data: "logout" }]
      ]
    }
  };
  
  bot.sendMessage(
    chatId,
    "🤖 *Бот для получения уведомлений*\n\n" +
    "Доступные команды:\n" +
    "/start - Начать авторизацию\n" +
    "/help - Показать это сообщение\n\n" +
    "Используйте кнопки ниже для управления доступом:",
    opts
  );
});

// Эндпоинт для получения сообщений с фронтенда
app.post("/send-notification", (req, res) => {
  const { comment, name, subject, tel } = req.body;

  // Логируем входящий запрос
  console.log("Получен запрос:", req.body);

  if (!name || !subject || !tel) {
    return res.status(400).json({ 
      error: "Обязательные поля: name, subject, tel" 
    });
  }

  // Форматируем сообщение с экранированием
  const message = `
🔔 *Новое уведомление*
━━━━━━━━━━━━━━━
👤 *Имя:* ${escapeMarkdown(name)}
📞 *Телефон:* ${escapeMarkdown(tel)}
📝 *Тема:* ${escapeMarkdown(subject)}
${comment ? `💬 *Сообщение:*\n${escapeMarkdown(comment)}\n━━━━━━━━━━━━━━━` : ""}
  `.trim();

  console.log(`Отправка уведомления ${authorizedUsers.size} пользователям`);

  let sentCount = 0;
  let errorCount = 0;

  authorizedUsers.forEach((chatId) => {
    bot
      .sendMessage(chatId, message, { 
        parse_mode: "MarkdownV2",
        reply_markup: {
          inline_keyboard: [
            [{ text: "🔄 Обновить статус", callback_data: "reconnect" }]
          ]
        }
      })
      .then(() => {
        sentCount++;
        console.log(`Успешно отправлено пользователю ${chatId}`);
      })
      .catch((error) => {
        errorCount++;
        console.error(`Ошибка отправки для ${chatId}:`, error.message);
        
        // Удаляем невалидные chatId из хранилища
        if (error.response?.statusCode === 403) {
          authorizedUsers.delete(chatId);
          userStates.delete(chatId);
          console.log(`Пользователь ${chatId} удален из авторизованных`);
        }
      });
  });

  res.json({ 
    success: true, 
    message: "Уведомления отправлены",
    stats: {
      totalUsers: authorizedUsers.size,
      sent: sentCount,
      errors: errorCount
    }
  });
});

// Эндпоинт для проверки статуса бота
app.get("/status", (req, res) => {
  res.json({
    status: "ok",
    authorizedUsers: authorizedUsers.size,
    userStates: userStates.size
  });
});

// Обработка ошибок бота
bot.on('error', (error) => {
  console.error('Ошибка бота:', error);
});

bot.on('polling_error', (error) => {
  console.error('Ошибка polling:', error);
});

// Запуск сервера
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🤖 Bot is running with token: ${TOKEN ? '✅' : '❌'}`);
});
// This file must be in the `public` directory

importScripts(
  "https://www.gstatic.com/firebasejs/9.2.0/firebase-app-compat.js"
);
importScripts(
  "https://www.gstatic.com/firebasejs/9.2.0/firebase-messaging-compat.js"
);

const firebaseConfig = {
  apiKey: "AIzaSyCVC1MLXSlqwgT-va1GrtSoqTPV_PM1t6A",
  authDomain: "sendnotification-0.firebaseapp.com",
  projectId: "sendnotification-0",
  storageBucket: "sendnotification-0.firebasestorage.app",
  messagingSenderId: "302964290219",
  appId: "1:302964290219:web:7a37b5954e3ec70e463dee",
  measurementId: "G-ZB5TJ5970X",
};
firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log("Received background message ", payload);

  const notificationTitle = payload.data.title;
  const notificationOptions = {
    body: payload.data.body,
    icon: "/favicon.svg",
    sound: "/notification-sound.mp3", // Sound added
    data: payload.data,
     vibrate: [200, 100, 200],
    actions: [
      { action: "reply", title: "Reply" },
      { action: "mark-as-read", title: "Mark as Read" },
    ],
  };
  self.registration.showNotification(notificationTitle, notificationOptions);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data;
  const appUrl = new URL(self.location.origin).href;
  const chatUrl =
    data.type === "group"
      ? `${appUrl}group/${data.conversationId}`
      : `${appUrl}chat/${data.senderId}`;

  if (event.action === "mark-as-read") {
    // ## THIS IS THE NEW LOGIC ##
    // 1. Create a broadcast channel to talk to your open app.
    const channel = new BroadcastChannel("notification-actions");

    // 2. Determine the correct conversation ID to send.
    const conversationIdForAction =
      data.type === "group" ? data.conversationId : data.roomName; // Use the roomName we added from the backend

    // 3. Send a message to the main app with the task.
    if (conversationIdForAction) {
      channel.postMessage({
        type: "mark-as-read",
        conversationId: conversationIdForAction,
      });
      channel.close();
    }
  } else {
    // For "Reply" or a click on the notification body, open the window.
    event.waitUntil(clients.openWindow(chatUrl));
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Hellebusch",
    body: "Log today's actions",
    url: "/today",
  };
  try {
    payload = { ...payload, ...(event.data ? event.data.json() : {}) };
  } catch {
    // Keep the default check-in copy when the payload is not JSON.
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/notification-icon.png",
      data: { url: payload.url || "/today" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("/today", self.location.origin).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (windows) => {
        const today = windows.find((client) => client.url === target);
        if (today) return today.focus();
        return self.clients.openWindow(target);
      }),
  );
});

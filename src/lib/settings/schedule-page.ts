export type NotificationsAvailability =
  { available: true } | { available: false; reason: string };

// What the Schedule section shows, already turned into words on the server.
export type SchedulePage = {
  fetchTime: string;
  /** Local date and time of the next scheduled fetch, or null when nothing is scheduled. */
  nextFetchLabel: string | null;
  notifications: boolean;
  notificationsAvailability: NotificationsAvailability;
  signIn: {
    /** In the desktop app the second switch opens its window instead of the browser. */
    desktop: boolean;
    /** Why the switches cannot be used here, or null when they can. */
    disabledReason: string | null;
    autostart: boolean;
    openBrowser: boolean;
    /** Shown when Windows and the stored setting disagree. */
    note: string | null;
  };
  lastFetch: {
    outcome: "Succeeded" | "Partly succeeded" | "Failed";
    whenLabel: string;
    triggerLabel: string;
    sentence: string | null;
    notificationLabel: string | null;
  } | null;
  service: {
    /** Why the background service is not running here, or null when it is. */
    disabledReason: string | null;
    runningSince: string | null;
  };
};

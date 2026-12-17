import Constants from 'expo-constants';

/** Shown in the session list so people can tell their phones apart. */
export const deviceName = () => (Constants.deviceName ?? 'Phone').slice(0, 60);

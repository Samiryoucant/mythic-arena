// This service is deprecated for the P2P Multiplayer mode.
// We keep the file to satisfy any legacy imports but it performs no ops.

export const checkAndRequestApiKey = async (): Promise<boolean> => {
  return true; // Bypass key check for P2P mode
};

export const initializeGameStory = async () => {
  throw new Error("AI features disabled in Multiplayer mode");
};

export const processGameTurn = async () => {
  throw new Error("AI features disabled in Multiplayer mode");
};

export const generateImage = async () => {
  return null;
};

/// <reference types="vite/client" />

declare module '../amplify_outputs.json' {
  const value: {
    version: string;
    custom?: {
      agentRuntimeArn?: string;
      imageCompareApiUrl?: string;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  export default value;
}

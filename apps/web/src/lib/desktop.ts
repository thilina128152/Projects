declare global {
  interface Window {
    projectsDesktop?: { openOnline(address: string): Promise<boolean> };
  }
}

export const desktop = window.projectsDesktop;

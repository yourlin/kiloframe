/** These sections configure the studio itself, rather than a current project. */
export function isProjectScoped(pathname: string): boolean {
  const section = '/' + (pathname.split('/')[1] ?? '');
  return section !== '/settings' && section !== '/deployments' && section !== '/projects' && section !== '/login';
}

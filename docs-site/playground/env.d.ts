// The preview's stylesheet, which the bundle imports as text.
declare module "*.css" {
  const text: string
  export default text
}

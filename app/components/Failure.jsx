import { Component } from 'react'

// Without this, one fault while drawing would leave an empty window.
export class Failure extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    window.studio?.failed(String(error?.stack || error))
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="failure" role="alert">
        <h1>Something went wrong</h1>
        <p>Vopicast is starting again. Your recording is being saved.</p>
        <button className="primary" onClick={() => location.reload()}>
          Start again now
        </button>
      </main>
    )
  }
}

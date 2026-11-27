import './ui/styles.css'
import { PulseLensController } from './core/controller'
import { mountCompanionApp } from './ui/companionApp'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) {
  throw new Error('#app container not found')
}

const controller = new PulseLensController()
mountCompanionApp(root, controller)
void controller.init()

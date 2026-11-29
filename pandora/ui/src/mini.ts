import { mount } from "svelte";
// The mini player window (`mini.rs`): same fonts and theme tokens as the main window, its own small component.
import "@fontsource-variable/figtree";
import "./palettes.css";
import "./app.css";
import MiniPlayer from "./components/MiniPlayer.svelte";

const mini = mount(MiniPlayer, {
  target: document.getElementById("mini")!,
});

export default mini;

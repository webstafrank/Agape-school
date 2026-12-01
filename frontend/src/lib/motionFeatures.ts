// framer-motion's animation features, kept in their own module so they load in a
// separate chunk after the page has painted (see MotionProvider). domMax rather
// than domAnimation because the media slider uses drag/swipe.
import { domMax } from "framer-motion";

export default domMax;

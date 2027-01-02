// Native blur views don't exist under Jest; a plain View keeps layout and props.
const React = require('react');
const {View} = require('react-native');

const BlurView = props => React.createElement(View, props);
module.exports = {BlurView, VibrancyView: BlurView};

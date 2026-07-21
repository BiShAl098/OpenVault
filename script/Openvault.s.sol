// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.13;

import "forge-std/Script.sol";
import "../src/OpenVault.sol";

contract DeployOpenVault is Script {
    function run() external returns (OpenVault vault) {
        // Read the private key from an environment variable named PRIVATE_KEY
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerPrivateKey);

        vault = new OpenVault();

        vm.stopBroadcast();

        console2.log("OpenVault deployed at:", address(vault));
    }
}

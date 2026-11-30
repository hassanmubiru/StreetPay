// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {AgentPaymentVault} from "../src/AgentPaymentVault.sol";

contract DeployScript is Script {
    function run() external {
        // Load deployer key from env
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);

        console2.log("Deployer:", deployer);
        console2.log("Chain ID:", block.chainid);
        console2.log("Block:", block.number);

        vm.startBroadcast(deployerKey);

        AgentPaymentVault vault = new AgentPaymentVault();

        vm.stopBroadcast();

        console2.log("AgentPaymentVault deployed at:", address(vault));
        console2.log("Verify at: https://explorer-test.qday.info/address/", address(vault));
    }
}
